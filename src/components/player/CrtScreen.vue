<template>
  <canvas ref="canvas" class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from "vue";
import { createCrt } from "../../engine/crt";

const props = defineProps({
  look: { type: String, required: true },
  source: { type: Object, default: null },
  onDraw: { type: Function, required: true },
});

const canvas = ref(null);
let crt = null;
let stop = null;
onMounted(() => {
  try {
    crt = createCrt(canvas.value, props.look);
  } catch (e) {
    console.error("[crt] not available", e);
  }
  if (!crt) {
    canvas.value.hidden = true;
    return;
  }
  stop = props.onDraw((source) => crt.draw(source));
  // the game may be paused, so there is no next frame to wait for
  if (props.source) crt.draw(props.source);
});
onUnmounted(() => {
  stop?.();
  crt?.destroy();
});
</script>
