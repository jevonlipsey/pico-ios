import { isCalm } from "../motion/spring";

const DELAY = 450;
const TOLERANCE = 10;
// until then it may only be a tap
const BUILD_AFTER = 120;

/** Handlers for an element that can be tapped and held. */
export function useLongPress({ onTap, onHold }) {
  let timer = null;
  let start = null;
  let wasHeld = false;

  let sinking = null;

  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    sinking?.cancel();
    sinking = null;
  };
  /** Sinks while held, to show that something is coming. */
  const sink = (el) =>
    isCalm()
      ? null
      : el?.animate?.([{ scale: 0.94 }, { scale: 0.88 }], {
          duration: DELAY - BUILD_AFTER,
          delay: BUILD_AFTER,
          easing: "ease-in",
          fill: "forwards",
        });
  return {
    pointerdown(e) {
      wasHeld = false;
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY };
      cancel();
      const el = e.currentTarget;
      sinking = sink(el);
      timer = setTimeout(() => {
        cancel();
        // and springs back up with the menu
        if (!isCalm()) el?.animate?.([{ scale: 0.88 }, { scale: 1.05 }, { scale: 1 }], { duration: 300, easing: "ease-out" });
        wasHeld = true;
        onHold();
      }, DELAY);
    },
    pointermove(e) {
      if (timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > TOLERANCE) cancel();
    },
    pointerup: cancel,
    pointercancel: cancel,
    pointerleave: cancel,
    contextmenu(e) {
      e.preventDefault();
      // right click. touch screens send this too, after the timer
      if (e.pointerType === "mouse" || e.button === 2) {
        cancel();
        if (!wasHeld) onHold();
      }
    },
    click() {
      // the finger that opened the menu is lifted
      if (wasHeld) wasHeld = false;
      else onTap();
    },
  };
}
