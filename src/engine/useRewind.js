import { onUnmounted, ref, shallowRef, watch } from "vue";
import { useSettingsStore } from "../stores/settings";
import { Rewind } from "./Rewind";

// holding the button goes through the moments, half a second each, this fast
const STEP = 130;
// a shorter touch of the button was not meant
const SHORTEST = 120;

/**
 * Going back in a running game: by holding a button, or with a slider from the
 * pause menu.
 *
 * @param {import("vue").Ref} session the running game
 * @param {import("vue").Ref<boolean>} isRunning
 * @param {{ redraw: Function, onNotice: (text: string) => void }} events
 */
export function useRewind(session, isRunning, { redraw, onNotice }) {
  const settings = useSettingsStore();
  // while going back: how far, how far one can, and in seconds
  const position = shallowRef(null);
  const canRewind = ref(false);
  let rewind = null;
  let timer = null;
  let since = 0;
  let isClosing = false;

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

  function end() {
    clearInterval(timer);
    timer = null;
    rewind?.close();
    rewind = null;
    position.value = null;
    canRewind.value = false;
  }

  function onStop(reason) {
    if (position.value) session.value?.resume("rewind");
    end();
    if (reason !== "slow") return;
    settings.rewind = false;
    onNotice("Rewind was turned off, it is too slow on this device");
  }

  watch([isRunning, () => settings.rewind, session], begin, { flush: "sync" });
  onUnmounted(end);

  function show(back) {
    rewind.show(back);
    redraw();
    position.value = { back, length: rewind.length, seconds: rewind.seconds(back) };
  }

  /** Stops the game and shows the moment before. False if there is none. */
  function open() {
    if (position.value) return false;
    if (!rewind?.length || rewind.isBusy) return false;
    session.value.pause("rewind");
    rewind.hold();
    show(rewind.first);
    return true;
  }

  const goTo = (back) => position.value && !isClosing && show(Math.min(rewind.length, Math.max(0, back)));

  /** Continues from what is shown, or from where the game was. */
  async function close({ cancel = false } = {}) {
    clearInterval(timer);
    timer = null;
    if (!position.value || isClosing) return;
    isClosing = true;
    const target = session.value;
    const { back } = position.value;
    try {
      if (cancel || !back) show(0);
      else await rewind.goTo(back);
    } catch (e) {
      console.error("[rewind] could not go back", e);
      onNotice("Rewinding failed");
    } finally {
      isClosing = false;
    }
    if (session.value !== target) return;
    position.value = null;
    target.resume("rewind");
  }

  function hold() {
    if (timer || !open()) return;
    since = performance.now();
    timer = setInterval(() => goTo(position.value.back + 1), STEP);
  }

  function release() {
    if (timer) return close({ cancel: performance.now() - since < SHORTEST });
  }

  return {
    position,
    canRewind,
    /** After every frame. */
    tick() {
      rewind?.tick();
      if (canRewind.value !== !!rewind?.length) canRewind.value = !!rewind?.length;
    },
    open,
    goTo,
    close,
    hold,
    release,
  };
}
