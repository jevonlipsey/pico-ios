<template>
  <div
    ref="root"
    class="absolute inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center touch-pan-y overflow-y-auto no-scrollbar"
    data-testid="pause-menu"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
  >
    <div class="w-full max-w-xs m-auto p-4 grid gap-3 text-center [@media(max-height:480px)]:max-w-xl" :class="{ '[@media(max-height:480px)]:grid-cols-2': page !== 'saves' }">
      <h2 class="mb-2 text-pico-lg text-white font-pico font-pico-center truncate col-span-full">{{ title }}</h2>

      <SaveList v-if="page === 'saves'" :saves="saves" class="text-left" @load="$emit('load', $event)" @changed="loadSaves" />
      <p v-if="page === 'saves' && !saves.length" class="text-white/40 text-sm py-6">No saves yet</p>

      <button
        v-for="(item, index) in items"
        :key="item.label"
        data-nav
        :data-nav-start="(startAt ? item.label === startAt : index === 0) ? '' : undefined"
        class="px-6 py-3 rounded-xl w-full font-pico font-pico-center text-pico text-white glass-button [@media(max-height:480px)]:py-2.5"
        :class="{ '!border-red-500/50 text-red-300': item.danger }"
        @click="item.run"
      >
        {{ item.label }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useNavigation } from "../../composables/useNavigation";
import { states } from "../../saves/states";
import SaveList from "../SaveList.vue";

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

const items = computed(() => {
  const back = { label: "Back", run: goTo("main") };
  const undo = props.canUndo && { label: "Undo load", run: () => emit("undo") };
  if (page.value === "saves") return [undo, back].filter(Boolean);
  if (page.value === "more") {
    return [
      { label: `Speed: ${props.speed}x`, run: () => emit("speed", next([1, 2, 4], props.speed)) },
      props.hasOthers && { label: "Random game", run: () => emit("switch", "random") },
      props.together && { label: `Play together: ${props.together}`, run: () => emit("together") },
      { label: "Paste text", run: () => emit("paste") },
      { label: "Share GIF", run: () => emit("gif") },
      { label: "Share screenshot", run: () => emit("screenshot") },
      props.hasPage && { label: "Open game page", run: () => emit("page") },
      back,
    ].filter(Boolean);
  }
  return [
    { label: "Resume", run: () => emit("resume") },
    props.canSave && { label: "Save state", run: () => emit("save") },
    saves.value.length && { label: "Load state", run: goTo("saves") },
    undo,
    props.canRewind && { label: "Rewind", run: () => emit("rewind") },
    props.hasOthers && { label: "Next game", run: () => emit("switch", "next") },
    props.mouseControl && {
      label: `Mouse control: ${props.mouseControl === "trackpad" ? "Trackpad" : "Tap"}`,
      run: () => emit("mouse-control", props.mouseControl === "trackpad" ? "tap" : "trackpad"),
    },
    props.tapButton && props.mouseControl !== "trackpad" && {
      label: `Tap: ${props.tapButton === 2 ? "right" : "left"} click`,
      run: () => emit("tap-button", 3 - props.tapButton),
    },
    { label: "Settings", run: () => emit("settings") },
    { label: "More", run: goTo("more") },
    { label: "Reset", run: () => emit("restart") },
    { label: "Exit", run: () => emit("exit"), danger: true },
  ].filter(Boolean);
});

const root = ref(null);
useNavigation(root, {
  onBack: () => (page.value === "main" ? emit("resume") : (page.value = "main")),
  on: {
    next: () => emit("switch", "next"),
    previous: () => emit("switch", "previous"),
  },
});

// swiping sideways goes to the next or previous game
let start = null;
const onTouchStart = (e) => {
  const { clientX: x, clientY: y } = e.changedTouches[0];
  start = { x, y };
};
const onTouchEnd = (e) => {
  if (!start || !props.hasOthers) return;
  const { clientX, clientY } = e.changedTouches[0];
  const dx = clientX - start.x;
  if (Math.abs(dx) > 90 && Math.abs(clientY - start.y) < 60) emit("switch", dx < 0 ? "next" : "previous");
  start = null;
};
</script>
