import { ref } from "vue";

const THRESHOLD = 0.8;

/** @param {import("vue").Ref<HTMLElement>} scroller */
export function usePullToRefresh(scroller, refresh) {
  const progress = ref(0);
  const isRefreshing = ref(false);
  let startY = null;

  const onStart = (e) => {
    startY = scroller.value.scrollTop <= 0 && !isRefreshing.value ? e.touches[0].clientY : null;
  };
  const onMove = (e) => {
    if (startY === null) return;
    // more and more resistance
    progress.value = Math.max(0, Math.min((e.touches[0].clientY - startY) / 160, 1.4));
  };
  const onEnd = async () => {
    startY = null;
    if (progress.value < THRESHOLD) {
      progress.value = 0;
      return;
    }
    isRefreshing.value = true;
    progress.value = 1;
    try {
      await refresh();
    } finally {
      isRefreshing.value = false;
      progress.value = 0;
    }
  };
  return { progress, isRefreshing, onStart, onMove, onEnd };
}
