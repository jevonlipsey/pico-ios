<template>
  <Transition name="offer">
    <div
      v-if="isOffered"
      class="fixed z-30 left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom)+16px)] glass-panel rounded-full p-1.5 flex items-center gap-1"
      data-testid="copied-link"
    >
      <button data-nav class="h-11 pl-4 pr-3 rounded-full text-sm font-medium whitespace-nowrap active:bg-white/10" @click="open">
        Play the link you copied
      </button>
      <button
        data-nav
        aria-label="Not now"
        class="w-11 h-11 rounded-full flex items-center justify-center text-white/50 active:bg-white/10"
        @click="isOffered = false"
      >
        <svg class="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
      </button>
    </div>
  </Transition>
</template>

<script setup>
import { onActivated, onDeactivated, onUnmounted, ref } from "vue";
import { App } from "@capacitor/app";
import { useGameActions } from "../../composables/useGameActions";
import { useImport } from "../../composables/useImport";
import { hasNewCopiedLink } from "../../services/copiedLink";

// long enough to notice, gone before it is in the way
const SHOWN_FOR = 12000;

const { paste } = useImport();
const { play } = useGameActions();
const isOffered = ref(false);
let isHere = false;
let timer;

async function look() {
  if (!isHere || !(await hasNewCopiedLink()) || !isHere) return;
  isOffered.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => (isOffered.value = false), SHOWN_FOR);
}

async function open() {
  isOffered.value = false;
  const id = await paste();
  if (typeof id === "string") play(id);
}

onActivated(() => {
  isHere = true;
  look();
});
onDeactivated(() => {
  isHere = false;
  isOffered.value = false;
});
const listener = App.addListener("appStateChange", ({ isActive }) => isActive && look());
onUnmounted(() => {
  clearTimeout(timer);
  listener.then((l) => l.remove());
});
</script>

<style scoped>
/* comes up from the bottom. translate, because transform centers it */
.offer-enter-active {
  transition: translate var(--pop), opacity var(--fade);
}
.offer-leave-active {
  transition: translate var(--out), opacity var(--out);
}
.offer-enter-from,
.offer-leave-to {
  opacity: 0;
  translate: 0 1.5rem;
}
</style>
