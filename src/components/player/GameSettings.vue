<template>
  <!--
    The settings over a paused game. They leave free what is being changed: the
    touch controls, or for the screen settings the picture.
  -->
  <!-- another place is another panel, so it leaves to one edge and comes from the other -->
  <div
    ref="panel"
    :key="from"
    class="absolute z-50 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar touch-pan-y glass-panel !bg-neutral-900/95 !backdrop-blur-none"
    :class="[placeClass, from]"
    :style="placeStyle"
    data-testid="game-settings"
  >
    <div :key="page" class="max-w-md mx-auto px-4 py-3" :class="turn">
      <SettingsPage
        :page="page"
        :game="game"
        :tap-button="tapButton"
        :mouse-control="mouseControl"
        :is-cursor-shown="isCursorShown"
        @mouse-control="$emit('mouse-control', $event)"
        @open="$emit('open', $event)"
        @back="$emit('back')"
        @load="$emit('load', $event)"
        @move-controls="$emit('move-controls')"
        @move-picture="$emit('move-picture')"
        @tap-button="$emit('tap-button', $event)"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { leaveBehind, takeOver } from "../../motion/ghost";
import SettingsPage from "../ui/SettingsPage.vue";

const props = defineProps({
  page: { type: String, required: true },
  game: { type: String, required: true },
  // the screen is higher than wide, with the picture at its top
  isTall: Boolean,
  side: { type: Number, required: true },
  // what a tap clicks in a game that reads the mouse, see SettingsPage
  tapButton: { type: Number, default: 0 },
  // and how its mouse is used, see SettingsPage
  mouseControl: { type: String, default: "" },
  isCursorShown: Boolean,
});
defineEmits(["open", "back", "load", "move-controls", "move-picture", "tap-button", "mouse-control"]);

const showsPicture = computed(() => props.page === "screen");

// the edge it is attached to, the middle of a wide screen has none
const from = computed(() => {
  if (props.isTall) return showsPicture.value ? "from-bottom" : "from-top";
  return showsPicture.value ? "from-right" : "from-middle";
});

const panel = ref(null);
// deeper pages come from the right, going back from the left
const turn = ref("");
const DEPTH = { main: 0, input: 2, saves: 2 };

/*
 * Set moving only once the page on it has found where its focus goes: it looks
 * for what is on screen, and a panel that is still coming is partly not.
 */
async function comeIn() {
  await nextTick();
  panel.value?.classList.add("panel-in");
}
onMounted(() => {
  takeOver(panel.value, "panel-out");
  comeIn();
});
watch(from, comeIn);
onBeforeUnmount(() => leaveBehind(panel.value, `panel-out ${from.value}`));
// before the next page is drawn: what is there now leaves
watch(
  () => props.page,
  (now, before) => {
    turn.value = (DEPTH[now] ?? 1) > (DEPTH[before] ?? 1) ? "page-deeper" : "page-back";
    // the classes still say where it was
    const edge = [...panel.value.classList].find((name) => name.startsWith("from-"));
    if ((now === "screen") !== (before === "screen")) return leaveBehind(panel.value, `panel-out ${edge}`);
    // the whole panel as it was: a copy inside it would keep it scrolled
    leaveBehind(panel.value, "content-out");
  },
);

const placeClass = computed(() => {
  if (props.isTall) {
    return showsPicture.value
      ? "inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)]"
      : "inset-x-0 top-0 pt-[env(safe-area-inset-top)]";
  }
  // sideways the controls are left and right of the picture
  return [
    "inset-y-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
    showsPicture.value ? "right-0 pr-[env(safe-area-inset-right)]" : "left-1/2 -translate-x-1/2",
  ];
});

const placeStyle = computed(() => {
  // the picture and what is above it
  const picture = `calc(${props.side}px + max(env(safe-area-inset-top), 30px))`;
  if (props.isTall) return showsPicture.value ? { top: picture } : { height: `min(${picture}, 68%)` };
  return { width: showsPicture.value ? "min(320px, 46%)" : `min(${props.side}px, 448px)` };
});
</script>
