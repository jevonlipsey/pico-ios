<template>
  <!-- the paused game shows the chosen moment. confirm on the slider plays from there -->
  <div
    ref="root"
    class="sheet-in absolute inset-x-0 z-40 flex justify-center p-3 touch-none"
    :style="below ? { top: `min(${below}px, 100% - 12rem)` } : { bottom: 0 }"
    data-testid="rewind"
  >
    <div class="w-full max-w-sm rounded-2xl glass-panel !bg-neutral-900/95 !backdrop-blur-none p-3 grid gap-1">
      <p class="text-center text-sm text-white/70 tabular-nums">{{ label }}</p>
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
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useNavigation } from "../../composables/useNavigation";
import { PRESS } from "../../engine/useRewind";
import { leaveBehind } from "../../motion/ghost";
import { haptics } from "../../utils/haptics";

const props = defineProps({
  // see useRewind. the slider is in ms, from the first moment to where the game was
  position: { type: Object, required: true },
  // where the picture ends, if there is space below it
  below: { type: Number, default: 0 },
});
const emit = defineEmits(["go", "move", "done", "cancel"]);

const root = ref(null);
useNavigation(root, { onBack: () => emit("cancel") });

onBeforeUnmount(() => leaveBehind(root.value, "sheet-out"));

// a light tick for every second that goes past
watch(() => Math.floor(props.position.seconds), () => haptics.impact());

const label = computed(() => (props.position.seconds >= 0.05 ? `${props.position.seconds.toFixed(1)} seconds back` : "Now"));
const step = ({ detail }) => emit("move", detail * PRESS);
</script>
