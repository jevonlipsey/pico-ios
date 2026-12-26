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
    <!-- as high as what the system has at the top -->
    <i ref="notch" class="absolute top-0 w-px h-[env(safe-area-inset-top)] invisible"></i>
    <template v-if="places">
      <TrackpadParts
        v-if="trackpadMode"
        ref="parts"
        :places="places"
        :skin="skin"
        :clicking="clicking"
        :is-touched="isTouched"
        :is-switching="isSwitching"
      />
      <template v-for="pad in shownPads" :key="pad.player">
        <!-- directions -->
        <div class="control" :class="{ 'is-flat': skin === 'pixel', 'is-thumbed': sticks[pad.player].held }" :style="styleOf(pad.dpad)" :data-control="pad.dpad">
          <!-- the pixel look is drawn in whole pixels, see pixelArt.js -->
          <template v-if="skin === 'pixel'">
            <template v-if="own.useJoystick">
              <svg class="absolute left-0 top-0" :width="art[pad.dpad].size" :height="art[pad.dpad].size" shape-rendering="crispEdges">
                <path v-for="(path, i) in art[pad.dpad].base" :key="i" :d="path" :fill="STICK_RINGS[i]" />
              </svg>
              <svg
                class="knob absolute"
                :width="art[pad.dpad].knob.size"
                :height="art[pad.dpad].knob.size"
                :style="{
                  left: `${art[pad.dpad].offset}px`,
                  top: `${art[pad.dpad].offset}px`,
                  transform: `translate3d(${Math.round(sticks[pad.player].x)}px, ${Math.round(sticks[pad.player].y)}px, 0)`,
                }"
                shape-rendering="crispEdges"
              >
                <path :d="art[pad.dpad].knob.rim" fill="#000" />
                <path :d="art[pad.dpad].knob.face" :fill="masks[pad.player] & DIRECTIONS ? '#fff1e8' : '#83769c'" />
                <path :d="art[pad.dpad].knob.glint" fill="#c2c3c7" />
              </svg>
            </template>
            <svg v-else :width="art[pad.dpad].size" :height="art[pad.dpad].size" shape-rendering="crispEdges">
              <path :d="art[pad.dpad].rim" fill="#000" />
              <path :d="art[pad.dpad].middle" fill="#83769c" />
              <template v-for="arm in ARMS" :key="arm.bit">
                <path :d="art[pad.dpad].arms[arm.name].face" :fill="masks[pad.player] & arm.bit ? '#fff1e8' : '#83769c'" />
                <path :d="art[pad.dpad].arms[arm.name].arrow" :fill="masks[pad.player] & arm.bit ? '#7e2553' : '#1d2b53'" />
              </template>
            </svg>
          </template>
          <div
            v-else-if="own.useJoystick"
            class="relative w-full h-full rounded-full"
            :class="face('border-2 border-white/10 bg-white/5')"
          >
            <div
              class="knob absolute w-1/3 h-1/3 top-1/3 left-1/3 rounded-full"
              :class="face('bg-white/20 shadow-lg border border-white/10', masks[pad.player] & DIRECTIONS)"
              :style="{ transform: `translate3d(${sticks[pad.player].x}px, ${sticks[pad.player].y}px, 0)` }"
            ></div>
          </div>
          <svg v-else-if="skin === 'classic'" viewBox="0 0 110 110" class="w-full h-full drop-shadow-2xl">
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
                :class="{ 'is-held': masks[pad.player] & arm.bit }"
                :fill="masks[pad.player] & arm.bit ? 'rgba(255,255,255,0.45)' : undefined"
              />
              <rect x="36" y="36" width="28" height="28" stroke="none" />
            </g>
          </svg>
          <!-- the other looks: one shape, and the arm that is held on it -->
          <svg v-else viewBox="0 0 110 110" class="w-full h-full">
            <g transform="translate(5,5)" :class="crossClass(skin)">
              <path v-if="skin === 'outline'" :d="CROSS" class="under" />
              <path :d="CROSS" />
              <!-- always there, so that letting go can fade -->
              <path
                v-for="arm in ARMS"
                :key="arm.bit"
                :d="arm.path"
                class="arm"
                :class="{ 'is-pressed': masks[pad.player] & arm.bit }"
              />
            </g>
          </svg>
          <span v-if="pads.length > 1" class="absolute top-0 left-0 text-[10px] font-bold text-white/50">P{{ pad.player + 1 }}</span>
        </div>

        <!-- O and X -->
        <div
          v-for="button in pad.buttons"
          :key="button.name"
          class="control rounded-full border"
          :class="[buttonClass(button, masks[pad.player] & button.bit), { 'is-flat': skin === 'pixel', 'is-down': masks[pad.player] & button.bit }]"
          :style="buttonStyle(button.name)"
          :data-control="button.name"
          :data-button="button.label"
        >
          <!-- one more pixel on every side for the border -->
          <svg
            v-if="skin === 'pixel'"
            class="absolute -left-px -top-px"
            :width="art[button.name].size"
            :height="art[button.name].size"
            shape-rendering="crispEdges"
          >
            <path :d="art[button.name].rim" fill="#000" />
            <path :d="art[button.name].face" :fill="masks[pad.player] & button.bit ? '#fff1e8' : PIXEL_COLORS[button.label].face" />
            <path v-if="!(masks[pad.player] & button.bit)" :d="art[button.name].glint" :fill="PIXEL_COLORS[button.label].glint" />
          </svg>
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
        :class="{ 'is-flat': skin === 'pixel', 'is-thumbed': held === pill.name }"
        :style="styleOf(pill.name)"
        :data-control="pill.name"
      >
        <!-- not tilted, which would blur its pixels -->
        <svg v-if="skin === 'pixel'" class="pill" :width="PIXEL_PILL.width" :height="PIXEL_PILL.height" shape-rendering="crispEdges">
          <path :d="PIXEL_PILL.rim" fill="#000" />
          <path :d="PIXEL_PILL.face" :fill="held === pill.name ? '#fff1e8' : '#83769c'" />
        </svg>
        <div
          v-else
          class="pill w-12 h-4 rounded-full -rotate-12"
          :class="face(['border border-white/10 shadow-sm', held === pill.name ? 'bg-white/50' : 'bg-white/20'], held === pill.name)"
        ></div>
        <span class="font-pico font-pico-center text-pico-sm text-white/50">{{ pill.label }}</span>
      </div>

      <!-- rewind and fast forward, while they are held -->
      <div
        v-for="name in shoulders"
        :key="name"
        class="control border"
        :class="[windClass(wound[name]), { 'is-pressed is-down': wound[name], 'is-flat': skin === 'pixel' }]"
        :style="windStyle(name)"
        :data-control="name"
      >
        <!-- one more pixel on every side for the border -->
        <svg
          v-if="skin === 'pixel'"
          class="absolute -left-px -top-px"
          :width="windSize(name).width"
          :height="windSize(name).height"
          shape-rendering="crispEdges"
        >
          <path :d="keyArt[name].rim" fill="#000" />
          <path :d="keyArt[name].face" :fill="wound[name] ? '#fff1e8' : '#83769c'" />
        </svg>
        <svg
          class="absolute -left-px -top-px"
          :width="windSize(name).width"
          :height="windSize(name).height"
          :viewBox="windSize(name).box"
          fill="currentColor"
          shape-rendering="crispEdges"
        >
          <path :d="WIND_GLYPHS[name]" />
        </svg>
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
import { leaveBehind } from "../../motion/ghost";
import { LEFT_CLICK, RIGHT_CLICK } from "../../input/Trackpad";
import { useSettingsStore } from "../../stores/settings";
import { haptics } from "../../utils/haptics";
import {
  CLASSIC_COLORS,
  CLASSIC_WIND,
  CLASSIC_WIND_PRESSED,
  crossClass,
  GLYPH_SIZE,
  GLYPHS,
  PIXEL_COLORS,
  skinClass,
  WIND_GLYPHS,
} from "./buttonSkins";
import { PIXEL_PILL, pixelButton, pixelDpad, pixelShoulder, pixelStick } from "./pixelArt";
import TrackpadParts, { HOLD_TIME } from "./TrackpadParts.vue";

const props = defineProps({
  isPortrait: Boolean,
  // the player wants to move the controls, see ControlsEditor
  isEditing: Boolean,
  moved: { type: Object, default: () => ({}) },
  // who plays on this screen, 0 to 7
  players: { type: Array, default: () => [0] },
  // which of "rewind" and "fast" there are, besides the buttons of PICO-8
  shoulders: { type: Array, default: () => [] },
  // the element with the game, which those must not cover
  picture: { type: Object, default: null },
  // changes when it is moved
  pictureAt: { type: Object, default: null },
  // the cart, which may have settings of its own
  game: { type: String, default: "" },
  // the mouse of the game, see input/Trackpad.js
  trackpad: { type: Object, default: null },
  // if it is used here: "on", "off" while the normal buttons are back, or ""
  trackpadMode: { type: String, default: "" },
});
const emit = defineEmits(["menu", "game-touch", "rewind", "fast", "swap"]);

const { LEFT, RIGHT, UP, DOWN, O, X, PAUSE } = PicoButton;
const DIRECTIONS = LEFT | RIGHT | UP | DOWN;
const ARMS = [
  { bit: UP, name: "up", path: "M36 36 V12 A4 4 0 0 1 64 12 V36" },
  { bit: DOWN, name: "down", path: "M36 64 V88 A4 4 0 0 0 64 88 V64" },
  { bit: LEFT, name: "left", path: "M36 36 H12 A4 4 0 0 0 12 64 H36" },
  { bit: RIGHT, name: "right", path: "M64 36 H88 A4 4 0 0 1 88 64 H64" },
];
// all four arms as one outline
const CROSS =
  "M36 36 V12 A14 14 0 0 1 64 12 V36 H88 A14 14 0 0 1 88 64 H64 V88 A14 14 0 0 1 36 88 V64 H12 A14 14 0 0 1 12 36 Z";
// pixel look: rings of the joystick from the outside in, and O and X
const STICK_RINGS = ["#000", "#83769c", "#000", "#1d2b53"];
const PILLS = [
  { name: "menu", label: "SELECT" },
  { name: "start", label: "START" },
];


const settings = useSettingsStore();
const own = computed(() => settings.forGame(props.game));
// how the buttons look, see buttonSkins.js
const skin = computed(() => own.value.buttonSkin);
const face = (classic, isPressed) =>
  skin.value === "classic" ? classic : [skinClass(skin.value), { "is-pressed": isPressed }];
const area = ref(null);
const size = reactive({ width: 0, height: 0 });
const notch = ref(null);
// what is free besides the other controls, see layout.js
const space = reactive({ picture: null, top: 0 });
const masks = reactive(new Array(8).fill(0));
const sticks = reactive(Array.from({ length: 8 }, () => ({ x: 0, y: 0, held: false })));
const held = ref("");

const actionButtons = computed(() => {
  const o = { label: "o", bit: O };
  const x = { label: "x", bit: X };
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
  size.width ? placeControls(size.width, size.height, props.isPortrait, props.moved, players.value, props.shoulders, space, props.trackpadMode) : null,
);
// with the trackpad the first player has no directions, O and X
const shownPads = computed(() => (places.value ? pads.value.filter((pad) => places.value[pad.dpad]) : []));
const styleOf = (name) => {
  const { x, y, width, height } = places.value[name];
  return {
    width: `${width}px`,
    height: `${height}px`,
    // whole pixels, or the pixel art on it gets blurry
    transform: `translate3d(${Math.round(x - width / 2)}px, ${Math.round(y - height / 2)}px, 0)`,
    // its middle where it is, so that `scale` does not move it
    transformOrigin: `${x}px ${y}px`,
  };
};

/*
 * The letters are drawn, not written: text has the spacing of its font around
 * it, so it can only be nearly in the middle. These have as many pixels on
 * every side, and the button is as large as it takes for that to come out even.
 */
/** Size of a button and of one pixel of its letter. */
const buttonSize = (name) => {
  const wanted = places.value[name].width;
  const pixel = Math.max(2, Math.round((wanted * 0.36) / GLYPH_SIZE));
  const margin = Math.round((wanted - pixel * GLYPH_SIZE) / 2);
  return { pixel, margin, size: pixel * GLYPH_SIZE + margin * 2 };
};
const buttonClass = ({ label }, isPressed) => {
  if (skin.value === "classic") return ["shadow-lg text-white", CLASSIC_COLORS[label], { "!bg-white/40": isPressed }];
  // the letter takes the colour of the face it was on
  if (skin.value === "pixel") {
    const text = isPressed ? (label === "o" ? "text-[#ff004d]" : "text-[#29adff]") : "text-[#fff1e8]";
    return ["border-transparent", text];
  }
  return [face("", isPressed), label === "o" ? "is-o" : "is-x"];
};
/** Paths of the pixel look. Only made anew when a control moves or changes size. */
const art = computed(() => {
  const made = {};
  if (skin.value !== "pixel" || !places.value) return made;
  for (const { dpad, buttons } of shownPads.value) {
    made[dpad] = (own.value.useJoystick ? pixelStick : pixelDpad)(places.value[dpad].width);
    for (const { name } of buttons) made[name] = pixelButton(buttonSize(name).size, buttonSize(name).pixel);
  }
  return made;
});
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
    transformOrigin: `${x}px ${y}px`,
  };
};

// rewind and fast forward: which are held, and how they look
const wound = reactive({ rewind: false, fast: false });
const windClass = (isPressed) => {
  if (skin.value === "classic") return isPressed ? CLASSIC_WIND_PRESSED : CLASSIC_WIND;
  if (skin.value === "pixel") return ["border-transparent", isPressed ? "text-[#7e2553]" : "text-[#1d2b53]"];
  return [skinClass(skin.value), "is-wind"];
};
/** Whole pixels, with as many on each side of the arrows. */
const windSize = (name) => {
  const { width: w, height: h } = places.value[name];
  const pixel = Math.max(h < 22 ? 1 : 2, Math.round((h * 0.36) / 7));
  const [x, y] = [Math.round((w - 9 * pixel) / 2), Math.round((h - 7 * pixel) / 2)];
  const [width, height] = [9 * pixel + 2 * x, 7 * pixel + 2 * y];
  return { width, height, pixel, box: `${-x / pixel} ${-y / pixel} ${width / pixel} ${height / pixel}` };
};
const windStyle = (name) => {
  const { width, height } = windSize(name);
  const { x, y } = places.value[name];
  return {
    width: `${width}px`,
    height: `${height}px`,
    // round where the edge of a gamepad would be
    borderRadius: (name === "fast" ? [10, height * 0.62, 14, 8] : [height * 0.62, 10, 8, 14]).map((r) => `${r}px`).join(" "),
    transform: `translate3d(${Math.round(x - width / 2)}px, ${Math.round(y - height / 2)}px, 0)`,
    transformOrigin: `${x}px ${y}px`,
  };
};
const keyArt = computed(() => {
  const made = {};
  if (skin.value !== "pixel" || !places.value) return made;
  for (const name of props.shoulders) {
    const { width, height } = windSize(name);
    made[name] = pixelShoulder(width, height, 2, name === "fast");
  }
  return made;
});

function wind(name, isHeld) {
  if (wound[name] === isHeld) return;
  wound[name] = isHeld;
  haptics.impact(isHeld ? ImpactStyle.Medium : ImpactStyle.Light);
  emit(name, isHeld);
}

// what the trackpad parts show
const parts = ref(null);
const clicking = reactive({ clickleft: false, clickright: false });
const isTouched = ref(false);
const isSwitching = ref(false);
let switchTimer = null;

function holdSwitch(isHeld) {
  clearTimeout(switchTimer);
  if (isHeld && !isSwitching.value) haptics.impact(ImpactStyle.Light);
  isSwitching.value = isHeld;
  if (!isHeld) return;
  switchTimer = setTimeout(() => {
    haptics.impact(ImpactStyle.Heavy);
    releaseAll();
    emit("swap");
  }, HOLD_TIME);
}

const moveDot = (point) => {
  const { x, y, width, height } = places.value.pad;
  parts.value?.moveDot(point.x - x + width / 2, point.y - y + height / 2);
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
  if (finger.role === "wind") wind(finger.name, true);
  if (finger.role === "switch") holdSwitch(true);
  if (finger.role === "pad") {
    isTouched.value = true;
    moveDot(point);
    props.trackpad.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
  }
  if (finger.role === "click") {
    clicking[finger.name] = true;
    haptics.impact(ImpactStyle.Light);
    props.trackpad.press(finger.bit, `finger${e.pointerId}`);
  }
  update(finger, point);
}

/** What a finger that lands here will do. */
function grab(point) {
  const { menu, start } = places.value;
  if (isIn(point, menu, 4)) return { role: "menu" };
  if (isIn(point, start, 4)) return { role: "start", player: players.value[0], bits: PAUSE };
  const { switch: change, pad, clickleft, clickright } = places.value;
  if (change && isIn(point, change, 4)) return { role: "switch" };
  // exact hits first, because the controls of two players can be close
  for (const slop of [0, SLOP]) {
    // only for fingers that start there: a thumb that slides up does nothing
    const shoulder = slop && props.shoulders.find((name) => isNearest(point, name));
    if (shoulder) return { role: "wind", name: shoulder };
    if (clickleft && isIn(point, clickleft, slop)) return { role: "click", name: "clickleft", bit: LEFT_CLICK };
    if (clickright && isIn(point, clickright, slop)) return { role: "click", name: "clickright", bit: RIGHT_CLICK };
    if (pad && isIn(point, pad, slop / 2)) return { role: "pad" };
    for (const { player, dpad: dpadName, buttons } of shownPads.value) {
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
  for (const { player, buttons } of shownPads.value) {
    if (isBetween(point, ...buttons.map(({ name }) => places.value[name]))) return { role: "buttons", player, buttons };
  }
  return null;
}

/** How far it is from the edge of a control, 0 on it. */
const distanceTo = (point, { x, y, width, height }) =>
  Math.hypot(Math.max(0, Math.abs(point.x - x) - width / 2), Math.max(0, Math.abs(point.y - y) - height / 2));

/** Shoulder buttons are flat, so a little around them counts, unless something else is closer. */
function isNearest(point, name) {
  const distance = distanceTo(point, places.value[name]);
  return distance <= 10 && Object.entries(places.value).every(([other, place]) => other === name || distanceTo(point, place) > distance);
}

function isBetween(point, a, b) {
  const isClose = Math.hypot(a.x - b.x, a.y - b.y) < (a.width + b.width) * 0.9;
  const width = Math.abs(a.x - b.x) + (a.width + b.width) / 2;
  const height = Math.abs(a.y - b.y) + (a.height + b.height) / 2;
  return isClose && isIn(point, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width, height });
}

function onMove(e) {
  const finger = fingers.get(e.pointerId);
  if (!finger) return emit("game-touch", e);
  const point = at(e);
  if (finger.role === "pad") {
    moveDot(point);
    props.trackpad.move(e.pointerId, e.clientX, e.clientY, e.timeStamp);
  }
  // a thumb that slides off the switch did not mean it
  if (finger.role === "switch" && !isIn(point, places.value.switch, 16)) holdSwitch(false);
  update(finger, point);
}

function onUp(e) {
  const finger = fingers.get(e.pointerId);
  if (!finger) {
    emit("game-touch", e);
    return;
  }
  fingers.delete(e.pointerId);
  if (finger.role === "dpad") Object.assign(sticks[finger.player], { x: 0, y: 0, held: false });
  if (finger.role === held.value) held.value = "";
  if (finger.role === "wind") letGo(finger.name);
  if (finger.role === "switch") holdSwitch(false);
  if (finger.role === "pad") {
    props.trackpad.up(e.pointerId, e.timeStamp, e.type !== "pointerup");
    isTouched.value = isAnyOn("pad");
  }
  if (finger.role === "click") {
    props.trackpad.release(finger.bit, `finger${e.pointerId}`);
    clicking[finger.name] = isAnyOn("click", finger.name);
  }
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
  stick.held = true;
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

const isAnyOn = (role, name) => [...fingers.values()].some((finger) => finger.role === role && finger.name === name);

/** Two fingers may have been on it. */
function letGo(name) {
  if (![...fingers.values()].some((finger) => finger.name === name)) wind(name, false);
}

function releaseAll() {
  fingers.clear();
  for (const name of Object.keys(wound)) wind(name, false);
  held.value = "";
  for (const stick of sticks) Object.assign(stick, { x: 0, y: 0, held: false });
  clicking.clickleft = clicking.clickright = isTouched.value = false;
  holdSwitch(false);
  props.trackpad?.reset();
  send();
}
watch([players, () => props.trackpadMode], releaseAll);
// from one look to another, the old one fades over the new one. to the trackpad and back too
watch([skin, () => own.value.useJoystick, () => props.trackpadMode], () => leaveBehind(area.value, "looks-out"));

const measure = () => {
  size.width = area.value.clientWidth;
  size.height = area.value.clientHeight;
  const { left, top } = area.value.getBoundingClientRect();
  const picture = props.picture?.getBoundingClientRect();
  space.picture = picture?.width
    ? { x: picture.x + picture.width / 2 - left, y: picture.y + picture.height / 2 - top, width: picture.width, height: picture.height }
    : null;
  space.top = Math.max(0, notch.value.offsetHeight - top);
  releaseAll();
};
watch(() => props.pictureAt, measure, { flush: "post" });
let observer;
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  observer.observe(area.value);
  // it is not there yet when the controls are first
  watch(
    () => props.picture,
    (now, before) => {
      if (before) observer.unobserve(before);
      if (now) observer.observe(now);
    },
    { immediate: true },
  );
});
onUnmounted(() => {
  observer.disconnect();
  releaseAll();
});

/** The fingers on the pad and the click buttons no longer count, like after a menu. */
function releaseMouse() {
  for (const [id, finger] of fingers) if (finger.role === "pad" || finger.role === "click") fingers.delete(id);
  clicking.clickleft = clicking.clickright = isTouched.value = false;
}

defineExpose({ places, size, releaseMouse });
</script>

<style scoped>
.control {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform;
  pointer-events: none;
  /* how it looks after letting go. pressing is at once, the game gets its bits either way */
  transition: scale var(--press), translate var(--press), background-color var(--fade), border-color var(--fade);
}
.control.is-down {
  scale: 0.92;
  transition: none;
}
.pill {
  transition: scale var(--press), translate var(--press), background-color var(--fade);
}
.is-thumbed .pill {
  scale: 0.85;
  transition: none;
}
.knob {
  transition: transform var(--press);
}
.is-thumbed .knob {
  transition: none;
}
.control path {
  transition: fill var(--fade);
}
.control path.arm:not(.is-pressed) {
  fill: transparent;
  stroke: transparent;
  transition: fill var(--fade), stroke var(--fade);
}
.control path.is-held,
.control path.is-pressed {
  transition: none;
}
/* the pixel look stays on whole pixels: it goes down instead of getting smaller */
.control.is-flat,
.is-flat .pill {
  transition: translate 0.12s steps(2);
}
.control.is-flat.is-down,
.is-flat.is-thumbed .pill {
  scale: none;
  translate: 0 2px;
}
.is-flat .knob {
  transition-timing-function: steps(3);
  transition-duration: 0.09s;
}
.is-flat.is-thumbed .knob {
  transition: none;
}
.is-flat path {
  transition: none;
}
</style>
