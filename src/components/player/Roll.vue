<template>
  <!-- a value that changed in place rolls in, the one before rolls out -->
  <span class="roll">
    <span :key="value" :class="{ 'roll-in': old }">{{ value }}</span>
    <span v-if="old" :key="`old ${old}`" class="roll-out" aria-hidden="true" @animationend="old = ''">{{ old }}</span>
  </span>
</template>

<script setup>
import { ref, watch } from "vue";

const props = defineProps({ value: { type: String, required: true } });
const old = ref("");
watch(
  () => props.value,
  (now, before) => (old.value = before),
);
</script>

<style scoped>
.roll {
  display: inline-grid;
  text-indent: 0;
  /* cut off above and below only */
  clip-path: inset(0 -1em);
}
.roll > span {
  grid-area: 1 / 1;
}
.roll-in {
  animation: roll-in var(--move) backwards;
}
.roll-out {
  animation: roll-out var(--move) both;
}
@keyframes roll-in {
  from {
    translate: 0 110%;
  }
}
@keyframes roll-out {
  to {
    translate: 0 -110%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .roll-in {
    animation: none;
  }
  .roll-out {
    display: none;
  }
}
</style>
