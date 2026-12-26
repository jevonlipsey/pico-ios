<template>
  <!-- on top of the paused game: what moves is its picture itself -->
  <div
    ref="root"
    class="absolute inset-0 z-40 touch-none select-none"
    data-testid="picture-editor"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <div
      data-nav
      role="button"
      aria-label="Move the picture"
      class="boxes-in absolute left-0 top-0 border-2 border-dashed cursor-move transition-colors"
      :class="isCarried || fingers.size ? 'border-solid border-purple-400 bg-purple-500/10' : 'border-white/50'"
      :style="boxStyle"
      data-edit="picture"
      @pointerdown.prevent="onDown($event, '')"
      @touchstart.prevent
      @click="$event.detail || carry()"
    >
      <!-- larger than they look, for fingers. those of a picture as large as the screen are inside it -->
      <i
        v-for="handle in handles"
        :key="handle"
        class="absolute w-11 h-11 flex items-center justify-center"
        :class="PLACES[handle]"
        :data-handle="handle"
        @pointerdown.stop.prevent="onDown($event, handle)"
      >
        <b
          class="press block rounded-full bg-white shadow-lg shadow-black/50 border-2 border-purple-500"
          :class="handle.length === 2 ? 'w-5 h-5' : /n|s/.test(handle) ? 'w-8 h-3' : 'w-3 h-8'"
        ></b>
      </i>
    </div>

    <div class="absolute z-10 rounded-2xl glass-panel !bg-neutral-900/95 !backdrop-blur-none p-4 grid gap-3" :class="[panelClass, isTall ? 'sheet-in' : 'drop-in']" data-testid="picture-panel">
      <p class="text-sm text-white/70 text-center">
        {{ isCarried ? "Move with the directions, then confirm" : "Drag to move. Pinch or drag the dots to resize." }}
      </p>
      <label v-for="slider in sliders" :key="slider.label" class="flex items-center gap-3">
        <span class="text-xs text-white/50 w-10 shrink-0">{{ slider.label }}</span>
        <input
          type="range"
          data-nav
          data-nav-step
          class="flex-1 min-w-0 accent-purple-500 h-8"
          :aria-label="slider.label"
          :min="smallest"
          :max="slider.max"
          step="1"
          :value="slider.value"
          @input="slider.set(Number($event.target.value))"
          @nav-step="slider.set(slider.value + $event.detail * STEP)"
        />
      </label>
      <button
        data-nav
        role="switch"
        :aria-checked="!isStretchable"
        class="press press-wide flex items-center justify-between gap-3 text-left text-sm"
        @click="toggleShape"
      >
        Lock aspect ratio
        <span class="w-12 h-7 shrink-0 rounded-full transition-colors duration-200 relative" :class="isStretchable ? 'bg-white/10' : 'bg-purple-500'">
          <span class="switch-knob absolute top-1 left-1 w-5 h-5 bg-white rounded-full shadow-sm"></span>
        </span>
      </button>
      <div class="flex gap-2">
        <button class="dialog-button flex-1 !px-2" data-nav @click="$emit('reset')">Reset</button>
        <button class="dialog-button-primary flex-1 !px-2" data-nav data-nav-start="always" @click="$emit('done')">Done</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onUnmounted, reactive, ref, watch } from "vue";
import { useNavigation } from "../../composables/useNavigation";
import { inputManager } from "../../input/InputManager";
import { SMALLEST_PICTURE } from "../../input/layout";
import { leaveBehind } from "../../motion/ghost";
import { haptics } from "../../utils/haptics";

/*
 * Everything is in pixels of the screen. What does not fit on it is corrected
 * by placePicture, so nothing here has to care about the edges.
 */
const props = defineProps({
  // { x, y, width, height }, by its middle
  picture: { type: Object, required: true },
  isStretchable: Boolean,
  screen: { type: Object, required: true },
  // where it is by itself: { x, y, side }
  home: { type: Object, required: true },
});
const emit = defineEmits(["update:picture", "update:isStretchable", "reset", "done"]);

const root = ref(null);
useNavigation(root, { onBack: () => emit("done") });

const boxStyle = computed(() => {
  const { x, y, width, height } = props.picture;
  return { width: `${width}px`, height: `${height}px`, transform: `translate(${x - width / 2}px, ${y - height / 2}px)` };
});
const change = (values) => emit("update:picture", { ...props.picture, ...values });

// ------------------------------------------------------------------ size

const STEP = 10;
const smallest = computed(() => Math.round(props.home.side * SMALLEST_PICTURE));
const sliders = computed(() => {
  const { width, height } = props.picture;
  const { screen, home } = props;
  if (!props.isStretchable) {
    return [{ label: "Size", value: width, max: home.side, set: (size) => change({ width: size, height: size }) }];
  }
  return [
    { label: "Width", value: width, max: screen.width, set: (size) => change({ width: size }) },
    { label: "Height", value: height, max: screen.height, set: (size) => change({ height: size }) },
  ];
});

function toggleShape() {
  const isFree = !props.isStretchable;
  emit("update:isStretchable", isFree);
  if (isFree) return;
  const size = Math.min(props.picture.width, props.picture.height);
  change({ width: size, height: size });
}

// ---------------------------------------------------------------- fingers

const CORNERS = ["nw", "ne", "sw", "se"];
const handles = computed(() => (props.isStretchable ? [...CORNERS, "n", "s", "w", "e"] : CORNERS));
const PLACES = {
  nw: "left-0 top-0",
  ne: "right-0 top-0",
  sw: "left-0 bottom-0",
  se: "right-0 bottom-0",
  n: "top-0 left-1/2 -translate-x-1/2",
  s: "bottom-0 left-1/2 -translate-x-1/2",
  w: "left-0 top-1/2 -translate-y-1/2",
  e: "right-0 top-1/2 -translate-y-1/2",
};

const fingers = reactive(new Map()); // pointer id -> where it is
// how it all was when a finger came or went
let start = null;
const begin = (handle = "") => {
  start = { handle, picture: { ...props.picture }, fingers: [...fingers.values()].map((at) => ({ ...at })) };
};

function onDown(e, handle) {
  putDown();
  if (fingers.size > 1) return;
  root.value.setPointerCapture?.(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 1) haptics.impact();
  // a second finger always pinches
  begin(fingers.size === 1 ? handle : "");
}

function onMove(e) {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const now = [...fingers.values()];
  if (now.length === 2) return pinch(now);
  const dx = now[0].x - start.fingers[0].x;
  const dy = now[0].y - start.fingers[0].y;
  if (start.handle) return resize(dx, dy);
  const { x, y } = start.picture;
  change(snap({ x: x + dx, y: y + dy }));
}

function pinch(now) {
  const [middle, before] = [now, start.fingers].map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
  const [apart, was] = [now, start.fingers].map(([a, b]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)));
  const { x, y, width, height } = start.picture;
  const { factor, ...size } = scaled(width, height, apart / was);
  // what is between the fingers stays there
  change({ ...size, x: middle.x + (x - before.x) * factor, y: middle.y + (y - before.y) * factor });
}

/** Both sides by the same, until one of them cannot. */
function scaled(width, height, wanted) {
  const { screen, home } = props;
  const [maxWidth, maxHeight] = props.isStretchable ? [screen.width, screen.height] : [home.side, home.side];
  const largest = Math.min(maxWidth / width, maxHeight / height);
  const least = Math.max(smallest.value / width, smallest.value / height);
  const factor = Math.max(least, Math.min(largest, wanted));
  return { factor, width: width * factor, height: height * factor };
}

/** The side or corner across stays where it is. */
function resize(dx, dy) {
  const { handle, picture } = start;
  const signX = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const signY = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  let { width, height } = picture;
  // from the edge across to that of the screen
  const roomX = signX > 0 ? props.screen.width - picture.x + width / 2 : picture.x + width / 2;
  const roomY = signY > 0 ? props.screen.height - picture.y + height / 2 : picture.y + height / 2;
  if (props.isStretchable) {
    const within = (size, room) => Math.max(smallest.value, Math.min(room, size));
    if (signX) width = within(width + signX * dx, roomX);
    if (signY) height = within(height + signY * dy, roomY);
  } else {
    const by = (signX * dx + signY * dy) / 2;
    width = height = Math.max(smallest.value, Math.min(roomX, roomY, props.home.side, width + by));
  }
  change({
    width,
    height,
    x: picture.x + (signX * (width - picture.width)) / 2,
    y: picture.y + (signY * (height - picture.height)) / 2,
  });
}

/** It holds on a little to the middle, and to the height it has by itself. */
const SNAP = 8;
let snapped = "";
function snap({ x, y }) {
  const { home, picture } = props;
  const isMiddle = Math.abs(x - home.x) < SNAP;
  // with its top where that of the square is, or in the middle of it
  const lines = [home.y, home.y - home.side / 2 + picture.height / 2];
  const line = lines.find((at) => Math.abs(y - at) < SNAP);
  const now = `${isMiddle ? "x" : ""}${line ?? ""}`;
  if (now && now !== snapped) haptics.tick();
  snapped = now;
  return { x: isMiddle ? home.x : x, y: line ?? y };
}

function onUp(e) {
  if (!fingers.delete(e.pointerId)) return;
  if (fingers.size) begin();
  else settle();
}

// ------------------------------------------------- gamepads and keyboards

const MOVES = { "nav-left": [-1, 0], "nav-right": [1, 0], "nav-up": [0, -1], "nav-down": [0, 1] };
const isCarried = ref(false);
let removeLayer = null;
function carry() {
  isCarried.value = true;
  removeLayer = inputManager.addLayer((event) => {
    if (event === "confirm" || event === "back") return putDown();
    const [dx, dy] = MOVES[event] || [0, 0];
    if (dx || dy) change({ x: props.picture.x + dx * STEP, y: props.picture.y + dy * STEP });
  });
}
function putDown() {
  if (!isCarried.value) return;
  isCarried.value = false;
  removeLayer?.();
  removeLayer = null;
  settle();
}
onUnmounted(putDown);
onBeforeUnmount(() => leaveBehind(root.value, "editor-out"));

// ----------------------------------------------------------- where it goes

/*
 * Where the picture is not: at the bottom or the top of a high screen, on the
 * left or the right of a wide one. Not while a finger is down.
 */
const isTall = computed(() => props.screen.height > props.screen.width);
const isOnOtherSide = ref(false);
function settle() {
  const { picture, screen } = props;
  isOnOtherSide.value = isTall.value ? picture.y > screen.height * 0.6 : picture.x < screen.width * 0.42;
}
settle();
// turned while it is open: every finger starts over
watch(isTall, () => {
  fingers.clear();
  settle();
});
const panelClass = computed(() => {
  if (isTall.value) {
    return [
      "left-1/2 -translate-x-1/2 w-[min(92vw,360px)]",
      isOnOtherSide.value ? "top-[calc(env(safe-area-inset-top)+12px)]" : "bottom-[calc(env(safe-area-inset-bottom)+12px)]",
    ];
  }
  return [
    "top-1/2 -translate-y-1/2 w-52",
    isOnOtherSide.value ? "right-[max(env(safe-area-inset-right),12px)]" : "left-[max(env(safe-area-inset-left),12px)]",
  ];
});
</script>
