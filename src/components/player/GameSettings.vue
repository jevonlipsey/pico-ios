<template>
  <!--
    The settings over a paused game. They leave free what is being changed: the
    touch controls, or for the screen settings the picture.
  -->
  <div
    class="absolute z-50 overflow-y-auto overscroll-contain no-scrollbar touch-pan-y glass-panel !bg-neutral-900/95"
    :class="placeClass"
    :style="placeStyle"
    data-testid="game-settings"
  >
    <div class="max-w-md mx-auto px-4 py-3">
      <SettingsPage
        :key="page"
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
        @tap-button="$emit('tap-button', $event)"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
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
defineEmits(["open", "back", "load", "move-controls", "tap-button", "mouse-control"]);

const showsPicture = computed(() => props.page === "screen");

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
