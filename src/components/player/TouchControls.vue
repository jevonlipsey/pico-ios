<template>
  <!-- the whole area takes touches, so thumbs may start next to a control -->
  <div
    ref="area"
    class="absolute inset-0 touch-none select-none"
    data-testid="touch-controls"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <template v-if="places">
      <template v-for="pad in pads" :key="pad.player">
        <!-- directions -->
        <div class="control" :style="styleOf(pad.dpad)" :data-control="pad.dpad">
          <div
            v-if="settings.useJoystick"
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
              <rect x="36" y="36" width="28" height="28" />
            </g>
          </svg>
          <span v-if="pads.length > 1" class="absolute top-0 left-0 text-[10px] font-bold text-white/50">P{{ pad.player + 1 }}</span>
        </div>

        <!-- O and X -->
        <div class="control" :style="styleOf(pad.buttons)" :data-control="pad.buttons">
          <div
            v-for="button in actionButtons"
            :key="button.label"
            class="absolute w-[48%] h-[48%] rounded-full shadow-lg border flex items-center justify-center text-white font-bold font-pico"
            :class="[button.place, button.color, { '!bg-white/40 scale-95': masks[pad.player] & button.bit }]"
            :style="{ fontSize: `${places[pad.buttons].width * 0.2}px` }"
            :data-button="button.label"
          >
            {{ button.label }}
          </div>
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
        <span class="text-[10px] font-bold text-white/50 tracking-widest">{{ pill.label }}</span>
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
});
const emit = defineEmits(["menu", "game-touch"]);

const { LEFT, RIGHT, UP, DOWN, O, X, PAUSE } = PicoButton;
const ARMS = [
  { bit: UP, path: "M36 34 V12 A4 4 0 0 1 64 12 V34 H36" },
  { bit: DOWN, path: "M36 66 V88 A4 4 0 0 0 64 88 V66 H36" },
  { bit: LEFT, path: "M34 36 H12 A4 4 0 0 0 12 64 H34 V36" },
  { bit: RIGHT, path: "M66 36 H88 A4 4 0 0 1 88 64 H66 V36" },
];
const PILLS = [
  { name: "menu", label: "SELECT" },
  { name: "start", label: "START" },
];

const settings = useSettingsStore();
const area = ref(null);
const size = reactive({ width: 0, height: 0 });
const masks = reactive(new Array(8).fill(0));
const sticks = reactive(Array.from({ length: 8 }, () => ({ x: 0, y: 0 })));
const held = ref("");

const players = computed(() => (props.players.length ? props.players : [0]));
const pads = computed(() =>
  players.value.map((player, index) => ({
    player,
    dpad: controlName("dpad", index, player),
    buttons: controlName("buttons", index, player),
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
    transform: `translate3d(${x - width / 2}px, ${y - height / 2}px, 0)`,
  };
};

const actionButtons = computed(() => {
  const o = { label: "o", bit: O, color: "bg-red-500/20 border-red-500/50" };
  const x = { label: "x", bit: X, color: "bg-blue-500/20 border-blue-500/50" };
  const [right, left] = settings.swapButtons ? [x, o] : [o, x];
  return [
    { ...right, place: "top-[2%] right-[2%]" },
    { ...left, place: "bottom-[2%] left-[2%]" },
  ];
});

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
        const center = nearMiddle && !settings.useJoystick ? point : { x: dpad.x, y: dpad.y };
        return { role: "dpad", player, place: dpad, center: { ...center } };
      }
      if (isIn(point, places.value[buttons], slop)) return { role: "buttons", player, place: places.value[buttons] };
    }
  }
  return null;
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

  if (settings.useJoystick) {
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

function buttonBits(finger, point) {
  const { x, y, width } = finger.place;
  const half = width * 0.24;
  const offset = width * 0.24;
  let bits = 0;
  const [upper, lower] = actionButtons.value;
  // both at once when the thumb is in between
  if (isIn(point, { x: x + offset, y: y - offset, width: half * 2, height: half * 2 }, 10)) bits |= upper.bit;
  if (isIn(point, { x: x - offset, y: y + offset, width: half * 2, height: half * 2 }, 10)) bits |= lower.bit;
  return bits;
}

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
