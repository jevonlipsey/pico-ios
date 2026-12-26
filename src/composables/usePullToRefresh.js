import { onMounted, onUnmounted } from "vue";
import { haptics } from "../utils/haptics";

/** How far the list has to come down, in pixels. It also rests there meanwhile. */
const ENOUGH = 64;
// how long the closed ring stays when it is done
const CLOSED = 350;
// reading the folder takes a moment too short to see
const AT_LEAST = 600;
const SETTLE = "transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Follows the finger less the further it goes, like lists do on iOS. */
export const resist = (distance, height) => (1 - 1 / ((Math.max(0, distance) * 0.55) / height + 1)) * height;

/**
 * Pulling a list down at its top. iOS wants the same movement for its bouncing,
 * so this takes it over from the first move on, which only works with listeners
 * that are not passive.
 *
 * What moves is styled directly and once per frame: drawing the whole library
 * again for every move of the finger is not smooth.
 *
 * @param {{ scroller, content, spinner }} elements refs. the spinner is a ring
 *   in the gap above the content. The pull draws it, and it is closed once
 *   letting go refreshes: --part is how much of it there is
 * @param {() => Promise<string>} refresh resolves with what to tell
 * @param {(message: string) => void} tell called once the ring has closed, a
 *   message would cover it
 */
export function usePullToRefresh({ scroller, content, spinner }, refresh, tell) {
  // idle, pulling, ready (letting go refreshes), refreshing or done. not reactive,
  // the spinner has it as data-state for its classes
  let state = "idle";
  let start = null;
  let offset = 0;
  let frame = 0;

  function draw() {
    frame = 0;
    if (!content.value || !spinner.value) return;
    const part = Math.min(1, offset / ENOUGH);
    const transition = state === "pulling" || state === "ready" ? "none" : SETTLE;
    Object.assign(content.value.style, { transition, transform: offset ? `translate3d(0, ${offset}px, 0)` : "" });
    spinner.value.dataset.state = state;
    Object.assign(spinner.value.style, {
      transition,
      opacity: Math.min(1, part * 3),
      transform: `translate3d(-50%, ${offset / 2}px, 0)`,
    });
    if (state === "pulling" || state === "ready") spinner.value.style.setProperty("--part", part);
  }
  function moveTo(next) {
    offset = next;
    frame ||= requestAnimationFrame(draw);
  }

  const onStart = (e) => {
    const canPull = e.touches.length === 1 && scroller.value.scrollTop <= 0 && state === "idle";
    start = canPull ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onMove = (e) => {
    if (!start) return;
    const { clientX: x, clientY: y } = e.touches[0];
    if (state === "idle") {
      const dx = x - start.x;
      const dy = y - start.y;
      if (!dx && !dy) return;
      // the first move decides: scrolling the list, or something sideways
      if (dy <= 0 || Math.abs(dx) > dy) return void (start = null);
      state = "pulling";
      // iOS keeps the first few pixels to itself. counting them would be a jump
      start.y = y;
    }
    // not possible while iOS still bounces from the last movement, the pull counts anyway
    if (e.cancelable) e.preventDefault();
    const next = resist(y - start.y, scroller.value.clientHeight);
    const now = next >= ENOUGH ? "ready" : "pulling";
    if (now === "ready" && state !== "ready") haptics.impact();
    state = now;
    moveTo(next);
  };
  const onEnd = async (e) => {
    start = null;
    if (state !== "pulling" && state !== "ready") return;
    if (state !== "ready" || e.type !== "touchend") {
      state = "idle";
      moveTo(0);
      return;
    }
    state = "refreshing";
    moveTo(ENOUGH);
    try {
      const [message] = await Promise.all([refresh(), wait(AT_LEAST)]);
      state = "done";
      moveTo(ENOUGH);
      await wait(CLOSED);
      tell(message);
    } finally {
      state = "idle";
      moveTo(0);
    }
  };

  const listeners = { touchstart: onStart, touchmove: onMove, touchend: onEnd, touchcancel: onEnd };
  let element = null;
  onMounted(() => {
    element = scroller.value;
    for (const [type, listener] of Object.entries(listeners)) {
      element.addEventListener(type, listener, { passive: type !== "touchmove" });
    }
  });
  onUnmounted(() => {
    cancelAnimationFrame(frame);
    for (const [type, listener] of Object.entries(listeners)) element.removeEventListener(type, listener);
  });
}
