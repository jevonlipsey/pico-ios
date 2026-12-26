<template>
  <header class="flex items-center gap-4" :class="compact ? 'mb-3' : 'mb-8'">
    <button
      data-nav
      aria-label="Back"
      class="press-small w-11 h-11 shrink-0 rounded-full glass-button flex items-center justify-center"
      @click="(onBack || goBack)()"
    >
      <svg class="h-6 w-6 text-white/80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
      </svg>
    </button>
    <h1 class="font-pico text-white" :class="compact ? 'text-pico' : 'text-pico-lg md:text-pico-xl'">
      {{ title }}
    </h1>
  </header>
</template>

<script setup>
import { useGoBack } from "../../composables/useGoBack";

defineProps({
  title: { type: String, required: true },
  // instead of going to the screen before
  onBack: { type: Function, default: null },
  compact: Boolean,
});
const goBack = useGoBack();
</script>
