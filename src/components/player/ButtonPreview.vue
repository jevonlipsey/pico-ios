<template>
  <!-- O and X in one of the looks, small -->
  <span class="flex gap-1.5" aria-hidden="true">
    <span
      v-for="label in ['o', 'x']"
      :key="label"
      class="relative w-[28px] h-[28px] rounded-full border"
      :class="look(label)"
    >
      <svg v-if="skin === 'pixel'" class="absolute -left-px -top-px" width="28" height="28" shape-rendering="crispEdges">
        <path :d="PIXELS.rim" fill="#000" />
        <path :d="PIXELS.face" :fill="PIXEL_COLORS[label].face" />
      </svg>
      <!-- 14 of the 28 pixels -->
      <svg class="absolute -left-px -top-px w-[28px] h-[28px]" viewBox="-3.5 -3.5 14 14" fill="currentColor" shape-rendering="crispEdges">
        <path :d="GLYPHS[label]" />
      </svg>
    </span>
  </span>
</template>

<script setup>
import { CLASSIC_COLORS, GLYPHS, PIXEL_COLORS, skinClass } from "./buttonSkins";
import { pixelButton } from "./pixelArt";

const props = defineProps({ skin: { type: String, required: true } });
const PIXELS = pixelButton(28, 2);
const look = (label) => {
  if (props.skin === "classic") return ["text-white", CLASSIC_COLORS[label]];
  if (props.skin === "pixel") return "border-transparent text-[#fff1e8]";
  return [skinClass(props.skin), label === "o" ? "is-o" : "is-x"];
};
</script>
