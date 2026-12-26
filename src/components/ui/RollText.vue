<template>
  <!-- a value that changes: the old one leaves upwards, the new one follows -->
  <span class="roll">
    <Transition name="roll" @before-leave="retire">
      <span :key="text">{{ text }}</span>
    </Transition>
  </span>
</template>

<script setup>
import { retire } from "./lists";

defineProps({ text: { type: [String, Number], default: "" } });
</script>

<style>
.roll {
  display: inline-grid;
  justify-items: end;
}
.roll > * {
  grid-area: 1 / 1;
}
.roll-enter-active {
  transition:
    transform var(--move),
    opacity var(--fade);
}
.roll-leave-active {
  transition:
    transform var(--out),
    opacity var(--out);
}
.roll-enter-from {
  opacity: 0;
  transform: translateY(70%);
}
.roll-leave-to {
  opacity: 0;
  transform: translateY(-70%);
}
</style>
