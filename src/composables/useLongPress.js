const DELAY = 450;
const TOLERANCE = 10;

/** Handlers for an element that can be tapped and held. */
export function useLongPress({ onTap, onHold }) {
  let timer = null;
  let start = null;
  let wasHeld = false;

  const cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  return {
    pointerdown(e) {
      wasHeld = false;
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        timer = null;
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
