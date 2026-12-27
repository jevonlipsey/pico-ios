import { computed, onUnmounted, ref, shallowRef, watch } from "vue";
import { App } from "@capacitor/app";
import { TEST_CART } from "../cart/testCart";
import { library } from "../library/library";
import { states } from "../saves/states";
import { decodeState, encodeState } from "../saves/stateFile";
import { useSettingsStore } from "../stores/settings";
import { createPlayClock, playTime } from "../services/playTime";
import { share } from "../services/share";
import { stemOf } from "../library/names";
import { EngineSession } from "./EngineSession";
import { prepareLaunch } from "./launch";
import { Tape } from "./Tape";
import { useRewind } from "./useRewind";

const AUTOSAVE_EVERY = 5 * 60 * 1000;
// shorter visits do not replace the automatic save of a longer one
const WORTH_SAVING = 15 * 1000;
// while its button is held
const FAST = 3;

/** Pause menu cycles these; engine `P8.rate` supports fractions. */
export const GAME_SPEEDS = [0.25, 0.5, 0.75, 1, 2, 4];

/** @param {number} current */
export function nextGameSpeed(current) {
  return GAME_SPEEDS[(GAME_SPEEDS.indexOf(current) + 1) % GAME_SPEEDS.length];
}

/**
 * The game on screen: starting, saving, leaving. Reactive, one per player view.
 *
 * @param {import("vue").Ref<HTMLElement>} stage where the engine goes
 * @param {{ onQuit: Function, onCrash: Function, onProblem: (message: string) => void, onNotice: (text: string) => void }} events
 */
export function useGame(stage, events) {
  const settings = useSettingsStore();
  const session = shallowRef(null);
  const status = ref("idle"); // starting, running, failed
  const error = ref("");
  const downloading = ref(false);
  const speed = ref(1);
  const fastHeld = ref(false);
  const drawListeners = new Set();
  let id = null;
  let options = {};
  let runningSince = 0;
  let autosaved = false;
  let playClock = null;
  let loading = null;
  // the moment before the last load, packed like a save: unpacked it is over 20 MB
  const beforeLoad = shallowRef(null);

  const isRunning = computed(() => status.value === "running");
  const tape = new Tape();
  const redraw = (target = session.value) => {
    tape.step();
    drawListeners.forEach((draw) => draw(target.canvas, target));
  };
  const rewind = useRewind(session, isRunning, tape, { redraw, onNotice: events.onNotice });

  /** @param {{ param?: string, state?: string }} [launchOptions] */
  async function open(gameId, launchOptions = {}) {
    leave();
    id = gameId;
    options = launchOptions;
    status.value = "starting";
    error.value = "";
    speed.value = 1;
    fastHeld.value = false;

    let mine;
    try {
      const launch = await prepareLaunch(library, id, options);
      if (id !== gameId || !stage.value) return;
      mine = new EngineSession(launch, {
        onDraw() {
          redraw(mine);
          rewind.tick();
        },
        onFrame: () => events.onFrame?.(),
        onFetch: async (request) => {
          downloading.value = true;
          await request.catch(() => {});
          downloading.value = false;
        },
        onCrash: (message) => {
          stopClock();
          status.value = "failed";
          error.value = message;
          events.onCrash();
        },
        onQuit: () => events.onQuit(),
        onMessages: (lines) => {
          const text = [].concat(lines).map(String).filter((l) => l.trim()).join("\n");
          if (/error/i.test(text)) events.onProblem(text);
        },
        onCopy: (text) => share.text(text).then(() => events.onNotice("Copied")),
        onImage: (url) => share.dataUrl(`${stemOf(id)}.${url.slice(11, 14)}`, url),
        onFile: (name, contents) => share.bytes(name, toBytes(contents)),
      });
      session.value = mine;
      await mine.start(stage.value, { setup: applyAudio });
      if (session.value !== mine) return;
      if (options.state) {
        await loadState(options.state).catch((e) => {
          console.error("[game] could not load state", e);
          events.onNotice("This save could not be loaded");
        });
        if (session.value !== mine) return;
      }
      status.value = "running";
      runningSince = Date.now();
      autosaved = !!options.state;
      if (id !== TEST_CART) {
        library.markPlayed(id).catch((e) => console.warn("[game] could not note play", e));
        // menus and the background pause the game, and do not count
        playClock = createPlayClock({ onTime: (ms, now) => mine.pauses.size || playTime.add(gameId, ms, now) });
        playClock.start();
      }
    } catch (e) {
      // closed, or another game was opened while this one started
      if (id !== gameId || (mine && session.value !== mine)) return;
      console.error("[game] could not start", gameId, e);
      status.value = "failed";
      error.value = e.message || "This game could not be started.";
    }
  }

  const toBytes = (contents) =>
    typeof contents === "string" ? new TextEncoder().encode(contents) : new Uint8Array(contents);

  function applyAudio(target = session.value) {
    target?.setMuted(settings.muted);
    target?.setVolume(settings.volume);
    target?.setAudioMode(settings.mixAudio ? "ambient" : "auto");
  }
  watch([() => settings.muted, () => settings.volume, () => settings.mixAudio], () => applyAudio());
  watch([speed, fastHeld], () => {
    session.value?.setSpeed(fastHeld.value ? Math.max(speed.value, FAST) : speed.value);
    if (!rewind.position.value) tape.play(fastHeld.value ? "fast" : null);
  });

  function stopClock() {
    if (!playClock) return;
    playClock.stop();
    playClock = null;
    playTime.flush();
  }

  function close() {
    stopClock();
    session.value?.close();
    session.value = null;
    status.value = "idle";
    downloading.value = false;
    beforeLoad.value = null;
    loading = null;
    id = null;
  }

  /** Milliseconds since the game started. */
  const playedFor = () => (isRunning.value ? Date.now() - runningSince : 0);

  const restart = () => open(id, { ...options, state: undefined });

  // ------------------------------------------------------------------ saves

  /** Saves in a new slot. Returns its number. */
  async function saveState() {
    const { slot } = await states.save(id, session.value.snapshot());
    return slot;
  }

  /** A second press while loading must not take the loaded moment for the one before it. */
  const loadState = (file) => (loading ??= restoreFile(file).finally(() => (loading = null)));

  async function restoreFile(file) {
    const target = session.value;
    const state = await states.load(file);
    if (target !== session.value) return;
    // a game that starts with a state has no moment before it
    const before = isRunning.value ? target.snapshot() : null;
    target.restore(state);
    autosaved = true;
    if (before) keep(before);
  }

  /** Packing takes a moment, so loading does not wait for it. */
  function keep(snapshot) {
    const packed = encodeState(snapshot);
    beforeLoad.value = packed;
    packed.catch((e) => {
      console.error("[game] could not keep the moment before loading", e);
      if (beforeLoad.value === packed) beforeLoad.value = null;
    });
  }

  async function undoLoad() {
    const target = session.value;
    const packed = beforeLoad.value;
    if (!packed) return;
    const state = await decodeState(await packed);
    if (target !== session.value) return;
    target.restore(state);
    beforeLoad.value = null;
  }

  async function autosave() {
    if (!isRunning.value || id === TEST_CART) return;
    if (!autosaved && Date.now() - runningSince < WORTH_SAVING) return;
    autosaved = true;
    try {
      await states.save(id, session.value.snapshot(), { auto: true });
    } catch (e) {
      console.error("[game] autosave failed", e);
    }
  }

  /** Saves and closes. The picture is gone right away, saving goes on. */
  function leave() {
    const saving = autosave();
    close();
    return saving;
  }

  // -------------------------------------------------------------- lifecycle

  function setActive(isActive) {
    if (isActive) {
      session.value?.resume("background");
      return;
    }
    if (!session.value || session.value.pauses.has("background")) return;
    session.value.pause("background");
    playTime.flush();
    rewind.cancel();
    autosave();
  }
  const onVisibility = () => setActive(!document.hidden);
  document.addEventListener("visibilitychange", onVisibility);
  const listener = App.addListener("appStateChange", ({ isActive }) => setActive(isActive));
  const timer = setInterval(() => {
    if (!session.value?.pauses.size) autosave();
  }, AUTOSAVE_EVERY);

  onUnmounted(() => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    listener.then((l) => l.remove());
    leave();
  });

  return {
    session,
    status,
    error,
    downloading,
    isRunning,
    speed,
    fastHeld,
    open,
    close,
    leave,
    restart,
    playedFor,
    saveState,
    loadState,
    rewind,
    tape,
    undoLoad,
    canUndoLoad: computed(() => !!beforeLoad.value),
    /** Calls back with the canvas and the session after every frame. */
    onDraw(listener) {
      drawListeners.add(listener);
      return () => drawListeners.delete(listener);
    },
  };
}
