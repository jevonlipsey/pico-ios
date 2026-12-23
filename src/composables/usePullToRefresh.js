import { onMounted, onUnmounted, ref } from "vue";

const DISTANCE = 140;
const THRESHOLD = 0.8;
// reading the folder takes a moment too short to see
const AT_LEAST = 600;

/**
 * Pulling a list down at its top. iOS wants the same movement for its bouncing,
 * so this takes it over from the first move on, which only works with listeners
 * that are not passive.
 *
 * @param {import("vue").Ref<HTMLElement>} scroller
 * @param {() => Promise<void>} refresh
 */
export function usePullToRefresh(scroller, refresh) {
  /** 0 to 1.4, released from 0.8 on it refreshes */
  const progress = ref(0);
  const isRefreshing = ref(false);
  let start = null;
  let isPulling = false;

  const onStart = (e) => {
    const canPull = e.touches.length === 1 && scroller.value.scrollTop <= 0 && !isRefreshing.value;
    start = canPull ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    isPulling = false;
  };
  const onMove = (e) => {
    if (!start) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (!isPulling) {
      if (!dx && !dy) return;
      // the first move decides: scrolling the list, or something sideways
      if (dy <= 0 || Math.abs(dx) > dy) return void (start = null);
      isPulling = true;
    }
    // not possible while iOS still bounces from the last movement, the pull counts anyway
    if (e.cancelable) e.preventDefault();
    progress.value = Math.max(0, Math.min(dy / DISTANCE, 1.4));
  };
  const onEnd = async (e) => {
    const isEnough = isPulling && e.type === "touchend" && progress.value >= THRESHOLD;
    start = null;
    isPulling = false;
    if (isRefreshing.value) return;
    if (!isEnough) {
      progress.value = 0;
      return;
    }
    isRefreshing.value = true;
    progress.value = THRESHOLD;
    try {
      await Promise.all([refresh(), new Promise((resolve) => setTimeout(resolve, AT_LEAST))]);
    } finally {
      isRefreshing.value = false;
      progress.value = 0;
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
    for (const [type, listener] of Object.entries(listeners)) element.removeEventListener(type, listener);
  });
  return { progress, isRefreshing };
}
