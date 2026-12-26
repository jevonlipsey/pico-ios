import { onUnmounted, ref, shallowRef, watch } from "vue";
import { useSettingsStore } from "../stores/settings";
import { Rewind } from "./Rewind";

// how fast holding the button goes back: gently at first, like a tape
const SLOWEST = 0.7;
const FASTEST = 8;
const RAMP = 2600; // ms until it is at its fastest
// a shorter touch of the button was not meant
const SHORTEST = 120;
// after letting go, the picture comes to rest where the game can go on
const GLIDE = [140, 280];
// how fast the picture follows the slider, in ms
const FOLLOW = 70;
/** What one press of left or right does to the slider. */
export const PRESS = 500;

const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
/** Seconds of the game per second, after holding for this long. */
export const windingSpeed = (held) => SLOWEST + (FASTEST - SLOWEST) * smooth(clamp(held / RAMP, 0, 1));

/**
 * Going back in a running game: by holding a button, or with a slider from the
 * pause menu.
 *
 * @param {import("vue").Ref} session the running game
 * @param {import("vue").Ref<boolean>} isRunning
 * @param {import("./Tape").Tape} tape
 * @param {{ redraw: Function, onNotice: (text: string) => void }} events
 */
export function useRewind(session, isRunning, tape, { redraw, onNotice }) {
  const settings = useSettingsStore();
  // while going back: seconds back, and for the slider how far of what, in ms
  const position = shallowRef(null);
  const canRewind = ref(false);
  let rewind = null;
  let way = null; // how the time changes: { mode, at, ... }, null while playing
  let frame = null;

  function begin() {
    end();
    if (!settings.rewind || !isRunning.value || !session.value) return;
    try {
      rewind = new Rewind(session.value, { onStop });
    } catch (e) {
      // not enough memory, or no workers. games run without it
      console.error("[rewind] not available", e);
    }
  }

  function leave() {
    cancelAnimationFrame(frame);
    frame = null;
    way = null;
    position.value = null;
    tape.play(null);
  }

  function end() {
    leave();
    rewind?.close();
    rewind = null;
    canRewind.value = false;
  }

  function onStop(reason) {
    const target = session.value;
    end();
    target?.resume("rewind");
    if (reason !== "slow") return;
    settings.rewind = false;
    onNotice("Rewind was turned off, it is too slow on this device");
  }

  watch([isRunning, () => settings.rewind, session], begin, { flush: "sync" });
  onUnmounted(end);

  // ------------------------------------------------------------ every frame

  const MODES = {
    /** Faster the longer it is held. */
    hold(passed) {
      way.held += passed;
      way.at = Math.max(rewind.oldest, way.at - windingSpeed(way.held) * passed);
      tape.play(way.at > rewind.oldest ? "rewind" : "still");
    },
    /** The picture follows the slider. */
    slide(passed) {
      const rest = way.target - way.at;
      way.at = Math.abs(rest) < 5 ? way.target : way.at + rest * (1 - Math.exp(-passed / FOLLOW));
      tape.play(Math.abs(rest) < 5 ? null : "rewind");
    },
    /** To a rest at the target. */
    glide(passed) {
      way.passed += passed;
      const done = clamp(way.passed / way.duration, 0, 1);
      way.at = way.target + (way.from - way.target) * (1 - done) ** 3;
      if (done === 1) way.arrive();
    },
  };

  function step(now) {
    const passed = Math.min(50, now - (way.last ?? now));
    way.last = now;
    MODES[way.mode](passed);
    if (way) show();
  }

  function show() {
    rewind.show(way.at);
    redraw();
    position.value = {
      seconds: (rewind.time - way.at) / 1000,
      at: (way.target ?? way.at) - rewind.oldest,
      length: rewind.time - rewind.oldest,
      // the button was let go, the picture only comes to rest
      isReleased: way.mode === "glide",
    };
    frame = requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ for players

  function start(mode) {
    if (way || !rewind?.length || rewind.isBusy) return false;
    session.value.pause("rewind");
    rewind.hold();
    way = { mode, at: rewind.time, held: 0, ...(mode === "slide" && { target: rewind.time }) };
    show();
    return true;
  }

  /** Goes on from the closest moment to what is shown. */
  async function finish() {
    if (!way || way.mode === "glide") return;
    const mine = rewind;
    const target = session.value;
    // a short touch, or the slider is where the game was
    const isBack = way.mode === "hold" ? way.held >= SHORTEST : rewind.time - way.target > 1;
    const to = isBack ? rewind.closest(way.mode === "slide" ? way.target : way.at) : rewind.time;
    const duration = clamp(Math.abs(to - way.at) * 0.7, ...GLIDE);
    const arrived = new Promise((arrive) => {
      way = { mode: "glide", from: way.at, at: way.at, target: to, passed: 0, duration, arrive, last: way.last };
    });
    // the pictures move on while the worker unpacks
    const [apply] = await Promise.all([mine.prepare(to), arrived]);
    if (rewind !== mine) return;
    try {
      apply();
    } catch (e) {
      console.error("[rewind] could not go back", e);
      onNotice("Rewinding failed");
    }
    leave();
    target.resume("rewind");
  }

  /** Right away, for when something else happens. */
  function cancel() {
    // almost there. the rest happens below the menu
    if (!way || way.mode === "glide") return;
    rewind.show(rewind.time);
    redraw();
    leave();
    session.value?.resume("rewind");
  }

  return {
    position,
    canRewind,
    /** After every frame of the game. */
    tick() {
      rewind?.tick();
      const now = !!rewind?.length;
      if (canRewind.value !== now) canRewind.value = now;
    },
    hold: () => start("hold"),
    release: () => (way?.mode === "hold" ? finish() : undefined),
    open: () => start("slide"),
    /** @param {number} at ms after the first moment, like `position.at` */
    slideTo(at) {
      if (way?.mode === "slide") way.target = clamp(rewind.oldest + at, rewind.oldest, rewind.time);
    },
    /** The same from where the slider is now, in ms. */
    slideBy(change) {
      if (way?.mode === "slide") this.slideTo(way.target - rewind.oldest + change);
    },
    finish,
    cancel,
  };
}
