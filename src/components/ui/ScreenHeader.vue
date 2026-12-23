<template>
  <header class="flex items-center gap-4 mb-8">
    <button
      data-nav
      aria-label="Back"
      class="w-11 h-11 shrink-0 rounded-full bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors"
      @click="goBack"
    >
      <svg class="h-6 w-6 text-white/80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
      </svg>
    </button>
    <h1 class="font-pico-crisp text-white drop-shadow-md text-[clamp(1.5rem,5vw,3rem)]">
      {{ title }}
    </h1>
  </header>
</template>

<script setup>
import { useGoBack } from "../../composables/useGoBack";

defineProps({ title: { type: String, required: true } });
const goBack = useGoBack();
</script>
