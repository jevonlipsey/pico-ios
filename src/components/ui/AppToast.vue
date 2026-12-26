<template>
  <!-- comes down from behind the top edge. taps go through it -->
  <Transition name="toast">
    <div
      v-if="message"
      ref="pill"
      role="status"
      class="toast fixed top-[calc(env(safe-area-inset-top)+12px)] inset-x-0 mx-auto w-fit max-w-[90vw] z-[400] px-4 py-3 rounded-full glass-panel pointer-events-none text-sm font-medium text-center"
    >
      <span :key="stamp" class="block truncate" :class="{ 'toast-next': isNext }">{{ message }}</span>
    </div>
  </Transition>
</template>

<script setup>
import { nextTick, ref, watch } from "vue";
import { useToast } from "../../composables/useToast";
import { isCalm } from "../../motion/spring";

const { message, stamp } = useToast();
const pill = ref(null);
const isNext = ref(false);
let morph = null;

// another message while one is shown: it takes its place, with a small bump,
// and the pill opens or closes to fit
watch(stamp, async () => {
  const el = pill.value;
  isNext.value = !!el;
  if (!el || isCalm()) return;
  const before = el.offsetWidth;
  morph?.cancel();
  el.style.minWidth = "";
  await nextTick();
  if (!el.isConnected) return;
  el.animate({ scale: [1, 1.05, 1] }, { duration: 260, easing: "ease-out" });
  const after = el.offsetWidth;
  const side = Math.abs(after - before) / 2;
  if (side < 1) return;
  const cut = [`inset(0 ${side}px round 999px)`, "inset(0 0 round 999px)"];
  // a narrower one stays wide until it has closed
  if (after < before) el.style.minWidth = `${before}px`;
  morph = el.animate(
    { clipPath: after < before ? cut.reverse() : cut },
    { duration: 250, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
  );
  morph.onfinish = () => {
    el.style.minWidth = "";
    morph.cancel();
  };
});
</script>

<style>
.toast-enter-active {
  transition:
    transform var(--pop),
    opacity var(--fade);
}
.toast-leave-active {
  transition:
    transform var(--out),
    opacity var(--out);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(calc(-100% - env(safe-area-inset-top) - 16px)) scale(0.85);
}
.toast-next {
  animation: toast-next var(--fade);
}
@keyframes toast-next {
  from {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .toast-enter-active,
  .toast-leave-active {
    transition: opacity 0.15s linear !important;
  }
  .toast-enter-from,
  .toast-leave-to {
    transform: none;
  }
}
</style>
