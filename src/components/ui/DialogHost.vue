<template>
  <!-- one dim for all of them, so that it does not blink between two dialogs -->
  <div class="dialog-dim fixed inset-0 z-[300] bg-black/60 pointer-events-none" :class="{ 'is-on': dialogs.length }" aria-hidden="true"></div>
  <!-- what leaves is out of the way of the finger at once -->
  <TransitionGroup name="dialog" :duration="{ enter: 520, leave: 320 }" @before-leave="retire">
    <AppDialog v-for="(dialog, i) in dialogs" :key="dialog.id" :dialog="dialog" :covered="i < dialogs.length - 1" />
  </TransitionGroup>
</template>

<script setup>
import { useDialogs } from "../../composables/useDialogs";
import AppDialog from "./AppDialog.vue";
import { retire } from "./lists";

const { dialogs } = useDialogs();
</script>

<style>
.dialog-dim {
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--out),
    visibility 0s 0.2s;
}
.dialog-dim.is-on {
  opacity: 1;
  visibility: visible;
  transition: opacity var(--fade);
}
.dialog-panel {
  transition: opacity var(--fade);
}
/* opening pops from where the press was, see transform-origin in AppDialog */
.dialog-enter-active .dialog-panel {
  transition:
    transform var(--pop),
    opacity var(--fade);
}
.dialog-leave-active {
  pointer-events: none;
}
.dialog-leave-active .dialog-panel {
  transition:
    transform var(--out),
    opacity var(--out);
}
.dialog-enter-from .dialog-panel,
.dialog-leave-to .dialog-panel {
  opacity: 0;
  transform: scale(0.9);
}
/* on phones a list of choices is a sheet from the bottom edge */
@media (max-width: 639px) {
  .dialog-enter-active.is-sheet .dialog-panel {
    transition: transform var(--move);
  }
  .dialog-leave-active.is-sheet .dialog-panel {
    transition: transform var(--out);
  }
  .dialog-enter-from.is-sheet .dialog-panel,
  .dialog-leave-to.is-sheet .dialog-panel {
    opacity: 1;
    transform: translateY(calc(100% + env(safe-area-inset-bottom) + 1rem));
  }
  /* a finger threw it, the spring that follows takes it out */
  .dialog-leave-active.is-sheet .dialog-panel.is-thrown {
    transition: none;
  }
  .dialog-leave-to.is-sheet .dialog-panel.is-thrown {
    transform: none;
  }
}
/* what was chosen shows it while the dialog leaves */
.dialog-panel[data-picked] [aria-current]:not([data-chosen]) {
  background-color: rgb(255 255 255 / 0.05);
}
.dialog-panel [data-chosen] {
  background-color: rgb(168 85 247 / 0.55);
}
.dialog-panel [data-chosen].text-red-400 {
  background-color: rgb(239 68 68 / 0.35);
}
@media (prefers-reduced-motion: reduce) {
  .dialog-dim.is-on,
  .dialog-enter-active .dialog-panel,
  .dialog-leave-active .dialog-panel {
    transition: opacity 0.15s linear !important;
  }
  .dialog-enter-from .dialog-panel,
  .dialog-leave-to .dialog-panel,
  .dialog-enter-from.is-sheet .dialog-panel,
  .dialog-leave-to.is-sheet .dialog-panel {
    opacity: 0;
    transform: none;
  }
}
</style>
