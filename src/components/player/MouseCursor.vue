<template>
  <!--
    Our own cursor over the picture, for carts that draw none. It is no part of
    the picture, so it is in no save, GIF or screenshot.
  -->
  <svg
    ref="arrow"
    class="absolute left-0 top-0 pointer-events-none will-change-transform overflow-visible"
    :width="6 * cell.x"
    :height="10 * cell.y"
    preserveAspectRatio="none"
    viewBox="0 0 6 10"
    shape-rendering="crispEdges"
    data-testid="mouse-cursor"
  >
    <path :d="RIM" fill="#000" />
    <path :d="FACE" fill="#fff1e8" />
  </svg>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

const props = defineProps({
  // the size of the picture, in CSS pixels
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  // where it starts, in cart pixels
  at: { type: Object, required: true },
});

// an arrow, one pixel of it as large as one of the cart. its tip is the mouse
const ART = ["#", "##", "#o#", "#oo#", "#ooo#", "#oooo#", "#oo###", "#o#o#", "##.#o#", "....##"];
const pixels = (kind) =>
  ART.flatMap((row, y) => [...row].map((pixel, x) => (pixel === kind ? `M${x} ${y}h1v1h-1z` : ""))).join("");
const RIM = pixels("#");
const FACE = pixels("o");

const cell = computed(() => ({ x: props.width / 128, y: props.height / 128 }));
const arrow = ref(null);
let x = props.at.x;
let y = props.at.y;
let frame = null;

function draw() {
  frame = null;
  arrow.value.style.transform = `translate3d(${Math.round(x) * cell.value.x}px, ${Math.round(y) * cell.value.y}px, 0)`;
}

onMounted(draw);
watch(cell, draw, { flush: "post" });
onUnmounted(() => cancelAnimationFrame(frame));

defineExpose({
  /** Moves it, once per frame however often it is told. */
  move(toX, toY) {
    x = toX;
    y = toY;
    frame ??= requestAnimationFrame(draw);
  },
});
</script>
