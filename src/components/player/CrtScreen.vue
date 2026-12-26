<template>
  <canvas ref="canvas" class="absolute inset-0 w-full h-full pointer-events-none" data-testid="screen-fx"></canvas>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from "vue";
import { createCrt } from "../../engine/crt";

const props = defineProps({
  // see crt.js. "off" is only for the tape
  look: { type: String, required: true },
  source: { type: Object, default: null },
  onDraw: { type: Function, required: true },
  // the picture is wound, see Tape.js
  tape: { type: Object, default: null },
});

const canvas = ref(null);
let crt = null;
let stop = null;

function draw(source) {
  const isNeeded = props.look !== "off" || !!props.tape?.isOn;
  // without anything to add, the engine's own picture is the same and costs nothing
  canvas.value.style.visibility = isNeeded ? "" : "hidden";
  if (isNeeded) crt.draw(source, props.tape);
  else crt.rest();
}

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
  stop = props.onDraw(draw);
  // the game may be paused, so there is no next frame to wait for
  if (props.source) draw(props.source);
});
onUnmounted(() => {
  stop?.();
  crt?.destroy();
});
</script>
