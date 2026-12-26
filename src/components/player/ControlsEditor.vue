<template>
  <div
    ref="root"
    class="absolute inset-0 z-40 touch-none select-none"
    data-testid="controls-editor"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <div
      v-for="name in Object.keys(places)"
      :key="name"
      data-nav
      role="button"
      :aria-label="`Move ${labelOf(name)}`"
      class="boxes-in absolute left-0 top-0 border-2 border-dashed cursor-move"
      :class="[
        name === selected ? 'border-purple-400 bg-purple-500/20' : 'border-white/40 bg-white/5',
        /upper|lower|click/.test(name) ? 'rounded-full' : /rewind|fast/.test(name) ? 'rounded-xl' : 'rounded-2xl',
        { 'border-solid !bg-purple-500/50 shadow-xl shadow-purple-500/30': name === carried || name === dragging?.name },
      ]"
      :style="boxStyle(name)"
      :data-edit="name"
      @pointerdown.prevent="onDown($event, name)"
      @touchstart.prevent
      @click="$event.detail || carry(name)"
    ></div>

    <div
      class="drop-in fixed left-1/2 -translate-x-1/2 top-[calc(env(safe-area-inset-top)+12px)] w-[min(92vw,360px)] rounded-2xl glass-panel p-4"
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
          @input="setScale(Number($event.target.value))"
          @nav-step="resize($event.detail)"
        />
      </label>
      <div class="flex gap-2">
        <button class="dialog-button flex-1" data-nav @click="reset">Reset</button>
        <button class="dialog-button-primary flex-1" data-nav data-nav-start @click="$emit('done')">
          Done
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onUnmounted, ref } from "vue";
import { ImpactStyle } from "@capacitor/haptics";
import { useNavigation } from "../../composables/useNavigation";
import { inputManager } from "../../input/InputManager";
import { SCALES } from "../../input/layout";
import { leaveBehind } from "../../motion/ghost";
import { isCalm } from "../../motion/spring";
import { useSettingsStore } from "../../stores/settings";
import { haptics } from "../../utils/haptics";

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
    // so that scaling is about its own middle
    transformOrigin: `${x}px ${y}px`,
  };
};

const change = (name, values) =>
  emit("change", { ...props.moved, [name]: { ...props.moved[name], ...values } });

function setScale(scale) {
  const before = props.moved[selected.value]?.scale ?? 1;
  // felt where it passes its own size
  if (before !== 1 && (before - 1) * (scale - 1) <= 0) haptics.impact();
  change(selected.value, { scale });
}

function resize(direction) {
  const scale = (props.moved[selected.value]?.scale ?? 1) + direction * 0.05;
  setScale(Math.min(SCALES[1], Math.max(SCALES[0], Math.round(scale * 100) / 100)));
}

// ------------------------------------------------------------------ motion

/*
 * The real controls move with their boxes. They are styled here directly, only
 * with translate and scale, which leave their place (transform) alone.
 */
const control = (name) => root.value?.parentElement?.querySelector(`[data-control="${name}"]`);
const both = (name) => [control(name), root.value?.querySelector(`[data-edit="${name}"]`)].filter(Boolean);
const everything = () => [...(root.value?.parentElement?.querySelectorAll("[data-control], [data-edit]") || [])];

/** Picked up: a little larger and brighter. */
function lift(name, isCarried) {
  // what has to make room for it glides there
  const own = both(name);
  for (const el of everything()) if (!own.includes(el)) el.style.transition = "transform var(--move), scale var(--press)";
  for (const el of both(name)) {
    // a finger is followed exactly, steps of a gamepad glide
    el.style.transition = isCarried ? "transform var(--pop), scale var(--press)" : "scale var(--press)";
    el.style.translate = "";
    el.style.scale = "1.1";
    el.style.filter = "brightness(1.4)";
  }
  haptics.impact(ImpactStyle.Medium);
}
/** Back on the screen. What was pushed past an edge springs back. */
function drop(name) {
  for (const el of both(name)) {
    el.style.transition = "translate var(--press), scale var(--press), transform var(--pop)";
    el.style.translate = el.style.scale = el.style.filter = "";
  }
  haptics.impact();
}

/** Every control glides from where it is to where it belongs. */
async function reset() {
  putDown();
  const all = everything();
  const before = all.map((el) => el.getBoundingClientRect());
  emit("reset");
  await nextTick();
  if (isCalm()) return;
  all.forEach((el, i) => {
    el.style.transition = "none";
    el.style.translate = el.style.scale = "";
    const now = el.getBoundingClientRect();
    const was = before[i];
    el.style.translate = `${was.x + was.width / 2 - now.x - now.width / 2}px ${was.y + was.height / 2 - now.y - now.height / 2}px`;
    el.style.scale = was.width / now.width || "";
    // from there on
    el.getBoundingClientRect();
    el.style.transition = "translate var(--move), scale var(--move)";
    el.style.translate = el.style.scale = "";
  });
}

onBeforeUnmount(() => {
  leaveBehind(root.value, "editor-out");
  // the controls get their own transitions back, which make presses instant
  for (const el of everything()) el.style.transition = el.style.translate = el.style.scale = el.style.filter = "";
});

// with a gamepad or keyboard: confirm picks a control up, and puts it down
const STEP = 10;
const MOVES = { "nav-left": [-1, 0], "nav-right": [1, 0], "nav-up": [0, -1], "nav-down": [0, 1] };
const carried = ref(null);
let removeLayer = null;
function carry(name) {
  putDown();
  selected.value = carried.value = name;
  lift(name, true);
  removeLayer = inputManager.addLayer((event) => {
    if (event === "confirm" || event === "back") return putDown();
    const [dx, dy] = MOVES[event] || [0, 0];
    if (!dx && !dy) return;
    const { x, y } = props.places[name];
    change(name, { x: (x + dx * STEP) / props.size.width, y: (y + dy * STEP) / props.size.height });
  });
}
function putDown() {
  if (carried.value) drop(carried.value);
  carried.value = null;
  removeLayer?.();
  removeLayer = null;
}
onUnmounted(putDown);

function onDown(e, name) {
  putDown();
  // a mouse may let go far from the box, a finger is captured anyway
  e.target.setPointerCapture?.(e.pointerId);
  selected.value = name;
  const { x, y } = props.places[name];
  dragging.value = { name, dx: x - e.clientX, dy: y - e.clientY };
  lift(name);
}

function onMove(e) {
  if (!dragging.value) return;
  const { name, dx, dy } = dragging.value;
  const { width, height } = props.places[name];
  // it stays inside, and gives a little where the finger goes on
  const within = (at, size, room) => {
    const inside = Math.min(Math.max(at, size / 2), Math.max(size / 2, room - size / 2));
    return [inside, isCalm() ? 0 : Math.max(-20, Math.min(20, (at - inside) * 0.25))];
  };
  const [x, overX] = within(e.clientX + dx, width, props.size.width);
  const [y, overY] = within(e.clientY + dy, height, props.size.height);
  for (const el of both(name)) el.style.translate = overX || overY ? `${overX}px ${overY}px` : "";
  change(name, { x: x / props.size.width, y: y / props.size.height });
}

function onUp() {
  if (!dragging.value) return;
  drop(dragging.value.name);
  dragging.value = null;
}
</script>
