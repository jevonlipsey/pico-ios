<template>
  <div class="antialiased text-white">
    <RouterView v-slot="{ Component }">
      <Transition :css="false" v-bind="screens">
        <KeepAlive include="LibraryView">
          <component :is="Component" :key="currentRoute.name === 'settings' ? currentRoute.path : currentRoute.name" />
        </KeepAlive>
      </Transition>
    </RouterView>

    <Transition name="page-over" @before-leave="retire">
      <ListImport v-if="pastedList" :links="pastedList" :add-link="addLink" :is-known="isKnown" @close="pastedList = null" />
    </Transition>
    <DialogHost />

    <AppToast />
  </div>
</template>

<script setup>
import { computed, onUnmounted, watch, watchEffect } from "vue";
import { useRouter } from "vue-router";
import ListImport from "./components/library/ListImport.vue";
import AppToast from "./components/ui/AppToast.vue";
import DialogHost from "./components/ui/DialogHost.vue";
import { retire } from "./components/ui/lists";
import { dismissDialogs, useDialogs } from "./composables/useDialogs";
import { pastedList } from "./composables/useImport";
import { useIncomingLinks } from "./composables/useIncomingLinks";
import { inputManager } from "./input/InputManager";
import { library } from "./library/library";
import { screenTransition } from "./motion/screens";
import { setUpAndroid } from "./services/android";
import { parseLink } from "./services/deepLinks";
import { setUpShortcuts } from "./services/shortcuts";
import { useSettingsStore } from "./stores/settings";
import { useSyncStore } from "./stores/sync";
import { watchRanges } from "./utils/ranges";

const settings = useSettingsStore();
const { currentRoute } = useRouter();

// which way the screens go. every page of the settings is a screen of its own
let change = { from: currentRoute.value, to: currentRoute.value };
watch(currentRoute, (to, from) => (change = { from, to }));
const screens = screenTransition(() => change);
// the game on screen may swap O and X for itself
const onScreen = computed(() =>
  settings.forGame(currentRoute.value.name === "player" ? currentRoute.value.query.cart : ""),
);

inputManager.start();
watchEffect(() =>
  inputManager.configure({
    keymap: settings.keymap,
    swapButtons: onScreen.value.swapButtons,
    players: { keyboard: settings.keyboardPlayer, gamepad: settings.gamepadPlayer },
  }),
);

// the highlight for gamepads and keyboards is hidden while touch is used
const showDevice = (device) => (document.documentElement.dataset.input = device);
showDevice(inputManager.device);
const stopDevice = inputManager.onDevice(showDevice);
const onPointer = (e) => inputManager.setDevice(e.pointerType === "mouse" ? "mouse" : "touch");
window.addEventListener("pointerdown", onPointer, true);

useIncomingLinks();
const stopRanges = watchRanges();
useSyncStore().start();
setUpAndroid(useDialogs().alert);
setUpShortcuts();

async function addLink(url) {
  const link = parseLink(url);
  await (link.bbsId ? library.addFromBbs(link.bbsId) : library.addFromWeb(link.web));
}
const isKnown = (url) => {
  const link = parseLink(url);
  return !!(link.bbsId ? library.findBbs(link.bbsId) : library.findSource(link.web));
};

watch(currentRoute, () => {
  // leaving a screen while typing would keep the keyboard open
  document.activeElement?.blur?.();
  // a link can open a game at any time, also over a question
  dismissDialogs();
  pastedList.value = null;
});

onUnmounted(() => {
  inputManager.stop?.();
  stopDevice();
  stopRanges();
  window.removeEventListener("pointerdown", onPointer, true);
});
</script>
