<template>
  <div
    ref="root"
    class="absolute inset-0 z-40 touch-none select-none"
    data-testid="controls-editor"
    @pointermove="onMove"
    @pointerup="dragging = null"
    @pointercancel="dragging = null"
  >
    <div
      v-for="name in Object.keys(places)"
      :key="name"
      data-nav
      role="button"
      :aria-label="`Move ${labelOf(name)}`"
      class="absolute left-0 top-0 border-2 border-dashed cursor-move"
      :class="[
        name === selected ? 'border-purple-400 bg-purple-500/20' : 'border-white/40 bg-white/5',
        /upper|lower|click/.test(name) ? 'rounded-full' : /rewind|fast/.test(name) ? 'rounded-xl' : 'rounded-2xl',
        { 'border-solid !bg-purple-500/50': name === carried },
      ]"
      :style="boxStyle(name)"
      :data-edit="name"
      @pointerdown.prevent="onDown($event, name)"
      @touchstart.prevent
      @click="$event.detail || carry(name)"
    ></div>

    <div
      class="fixed left-1/2 -translate-x-1/2 top-[calc(env(safe-area-inset-top)+12px)] w-[min(92vw,360px)] rounded-2xl glass-panel p-4"
    >
      <p class="text-sm text-white/70 text-center mb-3">
        {{ carried ? "Move with the directions, then confirm" : "Drag the controls where you want them" }}
      </p>
      <label class="flex items-center gap-3 mb-3">
        <span class="text-xs text-white/50 w-20">{{ labelOf(selected) }}</span>
        <input
          type="range"
          data-nav
          data-nav-step
          :min="SCALES[0]"
          :max="SCALES[1]"
          step="0.05"
          class="flex-1 accent-purple-500 h-8"
          aria-label="Size"
          :value="moved[selected]?.scale ?? 1"
          @input="change(selected, { scale: Number($event.target.value) })"
          @nav-step="resize($event.detail)"
        />
      </label>
      <div class="flex gap-2">
        <button class="dialog-button flex-1" data-nav @click="$emit('reset')">Reset</button>
        <button class="dialog-button-primary flex-1" data-nav data-nav-start @click="$emit('done')">
          Done
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onUnmounted, ref } from "vue";
import { useNavigation } from "../../composables/useNavigation";
import { inputManager } from "../../input/InputManager";
import { SCALES } from "../../input/layout";
import { useSettingsStore } from "../../stores/settings";

const props = defineProps({
  // from TouchControls: pixels, and the area they are in
  places: { type: Object, required: true },
  size: { type: Object, required: true },
  moved: { type: Object, required: true },
  game: { type: String, default: "" },
});
const emit = defineEmits(["change", "reset", "done"]);

const settings = useSettingsStore().forGame(props.game);
const LABELS = {
  dpad: "Directions",
  upper: settings.swapButtons ? "X" : "O",
  lower: settings.swapButtons ? "O" : "X",
  menu: "Select",
  rewind: "Rewind",
  fast: "Fast forward",
  start: "Start",
  pad: "Trackpad",
  clickleft: "Left click",
  clickright: "Right click",
  switch: "Switch",
};
const labelOf = (name) => {
  const [control, player] = name.split(".").reverse();
  return player ? `${LABELS[control]} ${player.toUpperCase()}` : LABELS[control];
};
const root = ref(null);
const selected = ref(props.places.dpad ? "dpad" : "pad");
const dragging = ref(null);
useNavigation(root, { onBack: () => emit("done") });

const boxStyle = (name) => {
  const { x, y, width, height } = props.places[name];
  return {
    width: `${width}px`,
    height: `${height}px`,
    transform: `translate(${x - width / 2}px, ${y - height / 2}px)`,
  };
};

const change = (name, values) =>
  emit("change", { ...props.moved, [name]: { ...props.moved[name], ...values } });

function resize(direction) {
  const scale = (props.moved[selected.value]?.scale ?? 1) + direction * 0.05;
  change(selected.value, { scale: Math.min(SCALES[1], Math.max(SCALES[0], Math.round(scale * 100) / 100)) });
}

// with a gamepad or keyboard: confirm picks a control up, and puts it down
const STEP = 10;
const MOVES = { "nav-left": [-1, 0], "nav-right": [1, 0], "nav-up": [0, -1], "nav-down": [0, 1] };
const carried = ref(null);
let removeLayer = null;
function carry(name) {
  selected.value = carried.value = name;
  removeLayer = inputManager.addLayer((event) => {
    if (event === "confirm" || event === "back") return putDown();
    const [dx, dy] = MOVES[event] || [0, 0];
    if (!dx && !dy) return;
    const { x, y } = props.places[name];
    change(name, { x: (x + dx * STEP) / props.size.width, y: (y + dy * STEP) / props.size.height });
  });
}
function putDown() {
  carried.value = null;
  removeLayer?.();
  removeLayer = null;
}
onUnmounted(putDown);

function onDown(e, name) {
  putDown();
  selected.value = name;
  const { x, y } = props.places[name];
  dragging.value = { name, dx: x - e.clientX, dy: y - e.clientY };
}

function onMove(e) {
  if (!dragging.value) return;
  const { name, dx, dy } = dragging.value;
  change(name, {
    x: (e.clientX + dx) / props.size.width,
    y: (e.clientY + dy) / props.size.height,
  });
}
</script>
