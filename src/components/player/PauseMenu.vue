<template>
  <!-- no blur: the dim is enough, and costs nothing while it fades over the game -->
  <div
    ref="root"
    class="menu-dim absolute inset-0 z-50 bg-black/[0.85] flex items-center justify-center touch-pan-y overflow-y-auto overflow-x-hidden no-scrollbar"
    data-testid="pause-menu"
    @touchstart.passive="onTouchStart"
    @touchmove.passive="onTouchMove"
    @touchend.passive="onTouchEnd"
    @touchcancel.passive="onTouchEnd"
  >
    <div ref="body" class="menu-body w-full max-w-xs m-auto">
      <div ref="grid" class="p-4 grid gap-3 text-center [@media(max-height:480px)]:max-w-xl" :class="{ '[@media(max-height:480px)]:grid-cols-2': page !== 'saves' }">
        <h2 ref="heading" :key="page" class="mb-2 text-pico-lg text-white font-pico font-pico-center truncate col-span-full" :class="{ 'menu-title': direction }">{{ title }}</h2>

        <SaveList v-if="page === 'saves'" :saves="saves" class="menu-item text-left" :class="direction" @load="$emit('load', $event)" @changed="loadSaves" />
        <p v-if="page === 'saves' && !saves.length" class="text-white/40 text-sm py-6">No saves yet</p>

        <button
          v-for="(item, index) in items"
          :key="`${page} ${item.label}`"
          data-nav
          :data-nav-start="(startAt ? item.label === startAt : index === 0) ? '' : undefined"
          class="menu-item px-6 py-3 rounded-xl w-full font-pico font-pico-center text-pico text-white glass-button [@media(max-height:480px)]:py-2.5"
          :class="[direction, { '!border-red-500/50 text-red-300': item.danger }]"
          :style="{ '--i': index }"
          @click="item.run"
        >
          {{ item.label }}<template v-if="item.value">{{ " " }}<RollText class="[text-indent:0] [clip-path:inset(0_-1em)]" :text="item.value" /></template>{{ item.after }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { inputManager } from "../../input/InputManager";
import { leaveBehind, takeOver } from "../../motion/ghost";
import { isCalm, Spring } from "../../motion/spring";
import { haptics } from "../../utils/haptics";
import { useNavigation } from "../../composables/useNavigation";
import { states } from "../../saves/states";
import SaveList from "../SaveList.vue";
import RollText from "../ui/RollText.vue";

const props = defineProps({
  gameId: { type: String, required: true },
  speed: { type: Number, required: true },
  hasOthers: Boolean,
  // the game came from the BBS or a web page
  hasPage: Boolean,
  canSave: Boolean,
  // a save was loaded, and the moment before it is kept
  canUndo: Boolean,
  // there are moments to go back to
  canRewind: Boolean,
  // playing with other devices: empty if that is not possible
  together: { type: String, default: "" },
  // what a tap clicks in a mouse game, 1 left or 2 right. 0 in other games
  tapButton: { type: Number, default: 0 },
  // "tap" or "trackpad" in a mouse game, empty in other games
  mouseControl: { type: String, default: "" },
  // where to begin, when coming back from the settings
  startAt: { type: String, default: "" },
});
const emit = defineEmits([
  "resume", "save", "load", "undo", "rewind", "restart", "exit", "speed", "paste", "gif", "screenshot", "switch", "together", "settings", "page", "tap-button", "mouse-control",
]);

const page = ref("main");
const saves = ref([]);
const loadSaves = async () => (saves.value = await states.of(props.gameId));
onMounted(loadSaves);

const title = computed(() => ({ main: "Pause", more: "More", saves: "Load state" })[page.value]);
const next = (list, value) => list[(list.indexOf(value) + 1) % list.length];
const goTo = (name) => () => (page.value = name);

// deeper pages come from the right, going back from the left
const direction = ref("");
const items = computed(() => {
  const back = { label: "Back", run: goTo("main") };
  const undo = props.canUndo && { label: "Undo load", run: () => emit("undo") };
  if (page.value === "saves") return [undo, back].filter(Boolean);
  if (page.value === "more") {
    return [
      { label: "Speed:", value: `${props.speed}x`, run: () => emit("speed", next([1, 2, 4], props.speed)) },
      props.hasOthers && { label: "Random game", run: () => emit("switch", "random") },
      props.together && { label: "Play together:", value: props.together, run: () => emit("together") },
      { label: "Paste text", run: () => emit("paste") },
      { label: "Share GIF", run: () => emit("gif") },
      { label: "Share screenshot", run: () => emit("screenshot") },
      props.hasPage && { label: "Open game page", run: () => emit("page") },
      back,
    ].filter(Boolean);
  }
  return [
    { label: "Resume", run: resume },
    props.canSave && { label: "Save state", run: () => emit("save") },
    saves.value.length && { label: "Load state", run: goTo("saves") },
    undo,
    props.canRewind && { label: "Rewind", run: () => emit("rewind") },
    props.hasOthers && { label: "Next game", run: () => emit("switch", "next") },
    props.mouseControl && {
      label: "Mouse:",
      value: props.mouseControl,
      run: () => emit("mouse-control", props.mouseControl === "trackpad" ? "tap" : "trackpad"),
    },
    props.tapButton && props.mouseControl !== "trackpad" && {
      label: "Tap:",
      value: props.tapButton === 2 ? "right" : "left",
      after: " click",
      run: () => emit("tap-button", 3 - props.tapButton),
    },
    { label: "Settings", run: openSettings },
    { label: "More", run: goTo("more") },
    { label: "Reset", run: () => emit("restart") },
    { label: "Exit", run: () => emit("exit"), danger: true },
  ].filter(Boolean);
});

const root = ref(null);
const body = ref(null);
const grid = ref(null);
const heading = ref(null);
useNavigation(root, {
  onBack: () => (page.value === "main" ? resume() : (page.value = "main")),
  on: {
    next: () => switchTo("next"),
    previous: () => switchTo("previous"),
  },
});

// the menu then leaves below the panel
let isUnder = false;
function openSettings() {
  isUnder = true;
  emit("settings");
}

function resume() {
  haptics.impact();
  emit("resume");
}

// ------------------------------------------------------------------ motion

onMounted(() => {
  takeOver(root.value, "menu-closing");
  // back from the settings it stays dim, only the items come
  if (props.startAt === "Settings") root.value.style.setProperty("--from", 1);
  // a finger sees it come out of the button it opened it with, others from the middle
  const button = inputManager.device === "touch" && !props.startAt && root.value.parentElement?.querySelector('[data-control="menu"], [aria-label="Menu"]');
  if (!button) return;
  const from = button.getBoundingClientRect();
  const to = body.value.getBoundingClientRect();
  body.value.style.transformOrigin = `${from.x + from.width / 2 - to.x}px ${from.y + from.height / 2 - to.y}px`;
});

// which way it was swiped out, if it was
let swipedOut = 0;
onBeforeUnmount(() => {
  const x = pull.value;
  pull.stop();
  const ghost = leaveBehind(root.value, swipedOut ? "menu-closing swiped" : isUnder ? "menu-closing under" : "menu-closing");
  if (ghost && isUnder) ghost.style.zIndex = "49";
  if (!ghost || !swipedOut) return;
  ghost.style.setProperty("--x", `${x}px`);
  ghost.style.setProperty("--dx", `${x + swipedOut * 140}px`);
  ghost.querySelector(".menu-body > div").style.translate = "";
});

// the old page leaves to one side, while the new one comes from the other
watch(page, async (now) => {
  direction.value = now === "main" ? "back" : "deeper";
  const old = grid.value;
  const titleTop = heading.value.getBoundingClientRect().top;
  const ghost = leaveBehind(old, "page-leaving");
  if (ghost) {
    const outer = old.offsetParent === root.value ? { offsetLeft: 0, offsetTop: 0 } : body.value;
    ghost.style.left = `${old.offsetLeft + outer.offsetLeft}px`;
    ghost.style.top = `${old.offsetTop + outer.offsetTop}px`;
    ghost.style.width = `${old.offsetWidth}px`;
    ghost.style.setProperty("--dx", now === "main" ? "32px" : "-32px");
    // out of the scaled box, which may still be moving
    root.value.append(ghost);
  }
  await nextTick();
  // the title moves from where it was to where the new height puts it
  if (heading.value) heading.value.style.setProperty("--dy", `${titleTop - heading.value.getBoundingClientRect().top}px`);
});

// swiping sideways goes to the next or previous game. the menu follows the finger
const pull = new Spring(0, (x) => grid.value && (grid.value.style.translate = x ? `${x}px` : ""), {
  stiffness: 420,
  damping: 32,
});

function switchTo(where) {
  if (!props.hasOthers) return;
  swipedOut = where === "next" ? -1 : 1;
  emit("switch", where);
}

let start = null;
const onTouchStart = (e) => {
  const { clientX: x, clientY: y } = e.changedTouches[0];
  // from where it is, if it is still springing back
  start = { x, y, from: pull.value, isSideways: null };
};
const onTouchMove = (e) => {
  if (!start || isCalm()) return;
  const dx = e.changedTouches[0].clientX - start.x;
  const dy = e.changedTouches[0].clientY - start.y;
  if (start.isSideways === null && Math.hypot(dx, dy) > 10) start.isSideways = Math.abs(dx) > Math.abs(dy);
  // much less if there is no other game
  if (start.isSideways) pull.set(start.from + dx * (props.hasOthers ? 0.5 : 0.12));
};
const onTouchEnd = (e) => {
  if (!start) return;
  const { clientX, clientY } = e.changedTouches[0];
  const dx = clientX - start.x;
  const isSwipe = e.type === "touchend" && Math.abs(dx) > 90 && Math.abs(clientY - start.y) < 60;
  start = null;
  if (isSwipe && props.hasOthers) switchTo(dx < 0 ? "next" : "previous");
  else pull.to(0);
};
</script>
