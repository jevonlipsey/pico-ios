<template>
  <!--
    What the trackpad adds to the touch controls, in all their looks. Only
    drawn here: the fingers are followed by TouchControls.
  -->
  <div
    v-if="places.pad"
    class="control overflow-hidden"
    :class="padClass"
    :style="styleOf(places.pad)"
    data-control="pad"
    :data-touched="isTouched ? '' : undefined"
  >
    <svg v-if="skin === 'pixel'" class="absolute left-0 top-0" :width="art.pad.width" :height="art.pad.height" shape-rendering="crispEdges">
      <path :d="art.pad.rim" fill="#000" />
      <path :d="art.pad.edge" :fill="isTouched ? '#fff1e8' : '#83769c'" />
      <path :d="art.pad.face" fill="#1d2b53" />
    </svg>
    <!-- under the finger, moved without rendering anything anew -->
    <i ref="dot" class="absolute left-0 top-0 -ml-4 -mt-4 w-8 h-8 rounded-full bg-white/20" :class="{ invisible: !isTouched }"></i>
  </div>

  <div
    v-for="button in buttons"
    :key="button.name"
    class="control rounded-full border"
    :class="[clickClass(clicking[button.name]), { 'is-down': clicking[button.name], 'is-flat': skin === 'pixel' }]"
    :style="styleOf(places[button.name])"
    :data-control="button.name"
    :data-held="clicking[button.name] ? '' : undefined"
  >
    <svg
      v-if="skin === 'pixel'"
      class="absolute -left-px -top-px"
      :width="art[button.name].size"
      :height="art[button.name].size"
      shape-rendering="crispEdges"
    >
      <path :d="art[button.name].rim" fill="#000" />
      <path :d="art[button.name].face" :fill="clicking[button.name] ? '#fff1e8' : '#83769c'" />
      <path v-if="!clicking[button.name]" :d="art[button.name].glint" fill="#c2c3c7" />
    </svg>
    <!-- a mouse, with the half that is clicked filled -->
    <svg
      class="absolute left-1/2 top-1/2"
      :width="7 * iconPixel(places[button.name])"
      :height="9 * iconPixel(places[button.name])"
      :style="{ margin: `${Math.round(-4.5 * iconPixel(places[button.name]))}px 0 0 ${Math.round(-3.5 * iconPixel(places[button.name]))}px` }"
      viewBox="0 0 7 9"
      fill="currentColor"
      shape-rendering="crispEdges"
    >
      <path :d="MOUSE_GLYPHS[button.name]" />
    </svg>
  </div>

  <!-- to the normal buttons and back, when held. looks like select and start -->
  <div
    v-if="places.switch"
    class="control flex flex-col items-center justify-center gap-1"
    :style="styleOf(places.switch)"
    data-control="switch"
  >
    <div class="relative" :class="{ '-rotate-12': skin !== 'pixel' }">
      <svg v-if="skin === 'pixel'" class="block" :width="PIXEL_PILL.width" :height="PIXEL_PILL.height" shape-rendering="crispEdges">
        <path :d="PIXEL_PILL.rim" fill="#000" />
        <path :d="PIXEL_PILL.face" fill="#83769c" />
      </svg>
      <div v-else class="w-12 h-4 rounded-full" :class="face('border border-white/10 shadow-sm bg-white/20')"></div>
      <!-- fills while it is held -->
      <i
        class="absolute inset-0 rounded-full bg-white transition-[clip-path] ease-linear"
        :style="{ clipPath: `inset(0 ${isSwitching ? 0 : 100}% 0 0 round 8px)`, transitionDuration: isSwitching ? `${HOLD_TIME}ms` : '0ms' }"
        data-testid="switch-fill"
      ></i>
    </div>
    <span class="font-pico font-pico-center text-pico-sm text-white/50">{{ places.pad ? "BUTTONS" : "MOUSE" }}</span>
  </div>
</template>

<script>
/** How long the switch is held, so that it is hard to hit by accident. */
export const HOLD_TIME = 400;
</script>

<script setup>
import { computed, ref } from "vue";
import { MOUSE_GLYPHS, skinClass } from "./buttonSkins";
import { PIXEL_PILL, pixelButton, pixelPad } from "./pixelArt";

const props = defineProps({
  // from placeControls
  places: { type: Object, required: true },
  skin: { type: String, required: true },
  // the names of the click buttons that are held
  clicking: { type: Object, required: true },
  // a finger is on the pad
  isTouched: Boolean,
  // and one on the switch
  isSwitching: Boolean,
});

const face = (classic) => (props.skin === "classic" ? classic : skinClass(props.skin));
const buttons = computed(() => (props.places.clickleft ? [{ name: "clickleft" }, { name: "clickright" }] : []));

const styleOf = ({ x, y, width, height }) => ({
  width: `${Math.round(width)}px`,
  height: `${Math.round(height)}px`,
  // whole pixels, or the pixel art on it gets blurry
  transform: `translate3d(${Math.round(x - width / 2)}px, ${Math.round(y - height / 2)}px, 0)`,
  // so that `scale` is about its own middle
  transformOrigin: `${x}px ${y}px`,
});

const padClass = computed(() => {
  if (props.skin === "pixel") return "";
  if (props.skin === "classic") return ["rounded-3xl border bg-white/[0.07]", props.isTouched ? "border-white/50" : "border-white/15"];
  return ["rounded-3xl is-pad", skinClass(props.skin), { "is-on": props.isTouched }];
});

const clickClass = (isHeld) => {
  if (props.skin === "classic") return ["shadow-lg", isHeld ? "bg-white/40 border-white/50 text-white" : "bg-white/10 border-white/20 text-white/80"];
  if (props.skin === "pixel") return ["border-transparent", isHeld ? "text-[#7e2553]" : "text-[#fff1e8]"];
  // neutral, like rewind and fast forward
  return [skinClass(props.skin), "is-wind", { "is-pressed": isHeld }];
};

/** Size of one pixel of the mouse on a button. */
const iconPixel = ({ width }) => Math.max(2, Math.round(width * 0.052));

/** Paths of the pixel look. */
const art = computed(() => {
  const made = {};
  if (props.skin !== "pixel") return made;
  const { pad } = props.places;
  if (pad) made.pad = pixelPad(Math.round(pad.width), Math.round(pad.height));
  for (const { name } of buttons.value) {
    const size = Math.round(props.places[name].width);
    // one more pixel on every side for the border
    made[name] = pixelButton(size, Math.max(2, Math.round((size * 0.36) / 7)));
  }
  return made;
});

const dot = ref(null);
defineExpose({
  /** @param {number} x from the left of the pad, y from its top */
  moveDot: (x, y) => dot.value && (dot.value.style.transform = `translate3d(${x}px, ${y}px, 0)`),
});
</script>

<style scoped>
.control {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform;
  pointer-events: none;
  /* like the other controls: down at once, springs back */
  transition: scale var(--press), translate var(--press), background-color var(--fade), border-color var(--fade);
}
.control.is-down {
  scale: 0.92;
  transition: none;
}
.control.is-flat {
  transition: translate 0.12s steps(2);
}
.control.is-flat.is-down {
  scale: none;
  translate: 0 2px;
}
</style>
