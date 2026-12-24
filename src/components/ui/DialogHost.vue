<template>
  <TransitionGroup name="dialog">
    <AppDialog v-for="dialog in dialogs" :key="dialog.id" :dialog="dialog" />
  </TransitionGroup>
</template>

<script setup>
import { useDialogs } from "../../composables/useDialogs";
import AppDialog from "./AppDialog.vue";

const { dialogs } = useDialogs();
</script>

<style>
.dialog-enter-active,
.dialog-leave-active {
  transition: opacity 0.18s ease;
}
.dialog-enter-active .dialog-panel,
.dialog-leave-active .dialog-panel {
  transition: transform 0.22s var(--ease-fluid);
}
.dialog-enter-from,
.dialog-leave-to {
  opacity: 0;
}
.dialog-enter-from .dialog-panel,
.dialog-leave-to .dialog-panel {
  transform: translateY(24px);
}
</style>
