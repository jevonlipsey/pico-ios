<template>
  <!--
    The whole area takes touches, so thumbs may start next to a control.
    Preventing touchstart keeps iOS from looking for text to select, which shows
    its magnifier. Neither user-select nor preventing pointerdown does that.
  -->
  <div
    ref="area"
    class="absolute inset-0 touch-none select-none"
    :style="{ opacity: own.buttonOpacity }"
    data-testid="touch-controls"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @touchstart.prevent
  >
    <template v-if="places">
      <template v-for="pad in pads" :key="pad.player">
        <!-- directions -->
        <div class="control" :style="styleOf(pad.dpad)" :data-control="pad.dpad">
          <div
            v-if="own.useJoystick"
            class="relative w-full h-full rounded-full border-2 border-white/10 bg-white/5"
          >
            <div
              class="absolute w-1/3 h-1/3 top-1/3 left-1/3 rounded-full bg-white/20 shadow-lg border border-white/10"
              :style="{ transform: `translate3d(${sticks[pad.player].x}px, ${sticks[pad.player].y}px, 0)` }"
            ></div>
          </div>
          <svg v-else viewBox="0 0 110 110" class="w-full h-full drop-shadow-2xl">
            <g
              transform="translate(5,5)"
              fill="rgba(255,255,255,0.12)"
              stroke="rgba(255,255,255,0.15)"
              stroke-width="0.5"
            >
              <path
                v-for="arm in ARMS"
                :key="arm.bit"
                :d="arm.path"
                :fill="masks[pad.player] & arm.bit ? 'rgba(255,255,255,0.45)' : undefined"
              />
              <rect x="36" y="36" width="28" height="28" stroke="none" />
            </g>
          </svg>
          <span v-if="pads.length > 1" class="absolute top-0 left-0 text-[10px] font-bold text-white/50">P{{ pad.player + 1 }}</span>
        </div>

        <!-- O and X -->
        <div
          v-for="button in pad.buttons"
          :key="button.name"
          class="control rounded-full shadow-lg border text-white"
          :class="[button.color, { '!bg-white/40': masks[pad.player] & button.bit }]"
          :style="buttonStyle(button.name)"
          :data-control="button.name"
          :data-button="button.label"
        >
          <!-- one more pixel on every side for the border -->
          <svg class="absolute -left-px -top-px w-[calc(100%+2px)] h-[calc(100%+2px)]" :viewBox="glyphBox(button.name)" fill="currentColor" shape-rendering="crispEdges">
            <path :d="GLYPHS[button.label]" />
          </svg>
        </div>
      </template>

      <!-- select opens our menu, start the one of the cart -->
      <div
        v-for="pill in PILLS"
        :key="pill.name"
        class="control flex flex-col items-center justify-center gap-1"
        :style="styleOf(pill.name)"
        :data-control="pill.name"
      >
        <div
          class="w-12 h-4 rounded-full border border-white/10 shadow-sm -rotate-12"
          :class="held === pill.name ? 'bg-white/50' : 'bg-white/20'"
        ></div>
        <span class="font-pico font-pico-center text-pico-sm text-white/50">{{ pill.label }}</span>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { ImpactStyle } from "@capacitor/haptics";
import { PicoButton } from "../../input/buttons";
import { directionOf } from "../../input/direction";
import { inputManager } from "../../input/InputManager";
import { controlName, placeControls } from "../../input/layout";
import { useSettingsStore } from "../../stores/settings";
import { haptics } from "../../utils/haptics";

const props = defineProps({
  isPortrait: Boolean,
  // the player wants to move the controls, see ControlsEditor
  isEditing: Boolean,
  moved: { type: Object, default: () => ({}) },
  // who plays on this screen, 0 to 7
  players: { type: Array, default: () => [0] },
  // the cart, which may have settings of its own
  game: { type: String, default: "" },
});
const emit = defineEmits(["menu", "game-touch"]);

const { LEFT, RIGHT, UP, DOWN, O, X, PAUSE } = PicoButton;
const ARMS = [
  { bit: UP, path: "M36 36 V12 A4 4 0 0 1 64 12 V36" },
  { bit: DOWN, path: "M36 64 V88 A4 4 0 0 0 64 88 V64" },
  { bit: LEFT, path: "M36 36 H12 A4 4 0 0 0 12 64 H36" },
  { bit: RIGHT, path: "M64 36 H88 A4 4 0 0 1 88 64 H64" },
];
const PILLS = [
  { name: "menu", label: "SELECT" },
  { name: "start", label: "START" },
];

const settings = useSettingsStore();
const own = computed(() => settings.forGame(props.game));
const area = ref(null);
const size = reactive({ width: 0, height: 0 });
const masks = reactive(new Array(8).fill(0));
const sticks = reactive(Array.from({ length: 8 }, () => ({ x: 0, y: 0 })));
const held = ref("");

const actionButtons = computed(() => {
  const o = { label: "o", bit: O, color: "bg-red-500/20 border-red-500/50" };
  const x = { label: "x", bit: X, color: "bg-blue-500/20 border-blue-500/50" };
  const [upper, lower] = own.value.swapButtons ? [x, o] : [o, x];
  return [
    { ...upper, slot: "upper" },
    { ...lower, slot: "lower" },
  ];
});

const players = computed(() => (props.players.length ? props.players : [0]));
const pads = computed(() =>
  players.value.map((player, index) => ({
    player,
    dpad: controlName("dpad", index, player),
    buttons: actionButtons.value.map((button) => ({ ...button, name: controlName(button.slot, index, player) })),
  })),
);
const places = computed(() =>
  size.width ? placeControls(size.width, size.height, props.isPortrait, props.moved, players.value) : null,
);
const styleOf = (name) => {
  const { x, y, width, height } = places.value[name];
  return {
    width: `${width}px`,
    height: `${height}px`,
    // whole pixels, or the pixel art on it gets blurry
    transform: `translate3d(${Math.round(x - width / 2)}px, ${Math.round(y - height / 2)}px, 0)`,
  };
};

/*
 * The letters are drawn, not written: text has the spacing of its font around
 * it, so it can only be nearly in the middle. These have as many pixels on
 * every side, and the button is as large as it takes for that to come out even.
 */
const GLYPH_SIZE = 7;
const pixelPath = (rows) =>
  rows.flatMap((row, y) => [...row].map((on, x) => (on === "#" ? `M${x} ${y}h1v1h-1z` : ""))).join("");
const GLYPHS = {
  o: pixelPath([" ##### ", "#######", "##   ##", "##   ##", "##   ##", "#######", " ##### "]),
  x: pixelPath(["##   ##", "### ###", " ##### ", "  ###  ", " ##### ", "### ###", "##   ##"]),
};
/** Size of a button and of one pixel of its letter. */
const buttonSize = (name) => {
  const wanted = places.value[name].width;
  const pixel = Math.max(2, Math.round((wanted * 0.36) / GLYPH_SIZE));
  const margin = Math.round((wanted - pixel * GLYPH_SIZE) / 2);
  return { pixel, margin, size: pixel * GLYPH_SIZE + margin * 2 };
};
const glyphBox = (name) => {
  const { pixel, margin, size } = buttonSize(name);
  return `${-margin / pixel} ${-margin / pixel} ${size / pixel} ${size / pixel}`;
};
const buttonStyle = (name) => {
  const { size } = buttonSize(name);
  const { x, y } = places.value[name];
  return {
    width: `${size}px`,
    height: `${size}px`,
    transform: `translate3d(${Math.round(x - size / 2)}px, ${Math.round(y - size / 2)}px, 0)`,
  };
};

// ---------------------------------------------------------------- touches

// pointer id -> what that finger does until it is lifted
const fingers = new Map();
const SLOP = 14;

const at = (e) => {
  const rect = area.value.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
};
const isIn = (point, place, slop = SLOP) =>
  Math.abs(point.x - place.x) <= place.width / 2 + slop &&
  Math.abs(point.y - place.y) <= place.height / 2 + slop;

function onDown(e) {
  if (props.isEditing || !places.value) return;
  const point = at(e);
  const finger = grab(point);
  if (!finger) {
    emit("game-touch", e);
    return;
  }
  e.preventDefault();
  area.value.setPointerCapture?.(e.pointerId);
  fingers.set(e.pointerId, finger);
  if (finger.role === "menu" || finger.role === "start") held.value = finger.role;
  update(finger, point);
}

/** What a finger that lands here will do. */
function grab(point) {
  const { menu, start } = places.value;
  if (isIn(point, menu, 4)) return { role: "menu" };
  if (isIn(point, start, 4)) return { role: "start", player: players.value[0], bits: PAUSE };
  // exact hits first, because the controls of two players can be close
  for (const slop of [0, SLOP]) {
    for (const { player, dpad: dpadName, buttons } of pads.value) {
      const dpad = places.value[dpadName];
      const isFree = ![...fingers.values()].some((f) => f.role === "dpad" && f.player === player);
      if (isFree && isIn(point, dpad, slop)) {
        // a touch near the middle makes that the middle, thumbs are not exact
        const nearMiddle = Math.hypot(point.x - dpad.x, point.y - dpad.y) < 20;
        const center = nearMiddle && !own.value.useJoystick ? point : { x: dpad.x, y: dpad.y };
        return { role: "dpad", player, place: dpad, center: { ...center } };
      }
      if (buttons.some(({ name }) => isIn(point, places.value[name], slop))) return { role: "buttons", player, buttons };
    }
  }
  // between the two, from where a thumb may roll onto one of them
  for (const { player, buttons } of pads.value) {
    if (isBetween(point, ...buttons.map(({ name }) => places.value[name]))) return { role: "buttons", player, buttons };
  }
  return null;
}

function isBetween(point, a, b) {
  const isClose = Math.hypot(a.x - b.x, a.y - b.y) < (a.width + b.width) * 0.9;
  const width = Math.abs(a.x - b.x) + (a.width + b.width) / 2;
  const height = Math.abs(a.y - b.y) + (a.height + b.height) / 2;
  return isClose && isIn(point, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width, height });
}

function onMove(e) {
  const finger = fingers.get(e.pointerId);
  if (finger) update(finger, at(e));
  else emit("game-touch", e);
}

function onUp(e) {
  const finger = fingers.get(e.pointerId);
  if (!finger) {
    emit("game-touch", e);
    return;
  }
  fingers.delete(e.pointerId);
  if (finger.role === "dpad") sticks[finger.player].x = sticks[finger.player].y = 0;
  if (finger.role === held.value) held.value = "";
  send();
  if (finger.role === "menu" && e.type === "pointerup" && isIn(at(e), places.value.menu, 20)) {
    haptics.impact(ImpactStyle.Heavy);
    emit("menu");
  }
}

function update(finger, point) {
  if (finger.role === "dpad") finger.bits = directionBits(finger, point);
  if (finger.role === "buttons") finger.bits = buttonBits(finger, point);
  send();
}

function directionBits(finger, point) {
  const { center, place: dpad } = finger;
  const stick = sticks[finger.player];
  let dx = point.x - center.x;
  let dy = point.y - center.y;

  if (own.value.useJoystick) {
    const reach = dpad.width * 0.27;
    const factor = Math.min(1, reach / (Math.hypot(dx, dy) || 1));
    stick.x = dx * factor;
    stick.y = dy * factor;
    return Math.hypot(dx, dy) < 10 ? 0 : directionOf(dx, dy, finger.bits);
  }

  dy *= 1.1;
  const distance = Math.hypot(dx, dy);
  if (distance < 15) return 0;
  // the middle slowly follows a thumb that drifts away
  if (distance > 60) {
    center.x += dx * 0.05;
    center.y += dy * 0.05;
  }
  return directionOf(dx, dy, finger.bits);
}

/** Both at once when the thumb is in between. */
const buttonBits = ({ buttons }, point) =>
  buttons.reduce((bits, { name, bit }) => (isIn(point, places.value[name], 10) ? bits | bit : bits), 0);

function send() {
  const next = new Array(8).fill(0);
  for (const { player, bits = 0 } of fingers.values()) if (bits) next[player] |= bits;
  // feel presses, and changes of direction
  if (next.some((mask, i) => mask & ~masks[i])) haptics.impact(ImpactStyle.Light);
  next.forEach((mask, i) => {
    masks[i] = mask;
    inputManager.setTouch(mask, i);
  });
}

function releaseAll() {
  fingers.clear();
  held.value = "";
  for (const stick of sticks) stick.x = stick.y = 0;
  send();
}
watch(players, releaseAll);

const measure = () => {
  size.width = area.value.clientWidth;
  size.height = area.value.clientHeight;
  releaseAll();
};
let observer;
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  observer.observe(area.value);
});
onUnmounted(() => {
  observer.disconnect();
  releaseAll();
});

defineExpose({ places, size });
</script>

<style scoped>
.control {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform;
  pointer-events: none;
}
</style>
