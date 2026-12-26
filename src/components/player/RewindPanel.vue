<template>
  <!-- the paused game shows the chosen moment. confirm on the slider plays from there -->
  <div
    ref="root"
    class="absolute inset-x-0 z-40 flex justify-center p-3 touch-none"
    :class="isBelow ? 'top-full' : 'bottom-0'"
    data-testid="rewind"
  >
    <div class="w-full max-w-sm rounded-2xl glass-panel p-3 grid gap-1">
      <p class="text-center text-sm text-white/70">{{ label }}</p>
      <input
        type="range"
        data-nav
        data-nav-start="always"
        data-nav-step
        class="w-full accent-purple-500 h-8"
        aria-label="Moment"
        min="0"
        :max="position.length"
        step="1"
        :value="position.at"
        @input="$emit('go', Number($event.target.value))"
        @nav-step="step"
        @click="$event.detail || $emit('done')"
      />
      <div class="grid grid-cols-2 gap-2">
        <button class="dialog-button" data-nav @click="$emit('cancel')">Cancel</button>
        <button class="dialog-button-primary" data-nav @click="$emit('done')">Play from here</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";
import { useNavigation } from "../../composables/useNavigation";
import { PRESS } from "../../engine/useRewind";

const props = defineProps({
  // see useRewind. the slider is in ms, from the first moment to where the game was
  position: { type: Object, required: true },
  // there is space below the picture
  isBelow: Boolean,
});
const emit = defineEmits(["go", "move", "done", "cancel"]);

const root = ref(null);
useNavigation(root, { onBack: () => emit("cancel") });

const label = computed(() => (props.position.seconds >= 0.05 ? `${props.position.seconds.toFixed(1)} seconds back` : "Now"));
const step = ({ detail }) => emit("move", detail * PRESS);
</script>
