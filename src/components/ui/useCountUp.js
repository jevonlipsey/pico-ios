import { onUnmounted, ref, watch } from "vue";
import { isCalm } from "../../motion/spring";

/** A number that counts to where it is, briefly. */
export function useCountUp(target, duration = 500) {
  const shown = ref(0);
  let frame = 0;
  watch(target, (to) => {
    cancelAnimationFrame(frame);
    const from = shown.value;
    if (isCalm()) return (shown.value = to);
    let start = 0;
    const tick = (now) => {
      start ||= now;
      const part = Math.min(1, (now - start) / duration);
      shown.value = part < 1 ? from + (to - from) * (1 - (1 - part) ** 3) : to;
      if (part < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  });
  onUnmounted(() => cancelAnimationFrame(frame));
  return shown;
}
