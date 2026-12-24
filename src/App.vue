<template>
  <div class="antialiased text-white">
    <RouterView v-slot="{ Component }">
      <Transition name="fade">
        <KeepAlive include="LibraryView">
          <component :is="Component" />
        </KeepAlive>
      </Transition>
    </RouterView>

    <DialogHost />

    <Transition name="toast">
      <div
        v-if="message"
        role="status"
        class="fixed top-[calc(env(safe-area-inset-top)+12px)] left-1/2 -translate-x-1/2 z-[400] max-w-[90vw] px-4 py-3 rounded-full glass-panel pointer-events-none text-sm font-medium truncate"
      >
        {{ message }}
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { onUnmounted, watch, watchEffect } from "vue";
import { useRouter } from "vue-router";
import DialogHost from "./components/ui/DialogHost.vue";
import { dismissDialogs, useDialogs } from "./composables/useDialogs";
import { useIncomingLinks } from "./composables/useIncomingLinks";
import { useToast } from "./composables/useToast";
import { inputManager } from "./input/InputManager";
import { setUpAndroid } from "./services/android";
import { setUpShortcuts } from "./services/shortcuts";
import { useSettingsStore } from "./stores/settings";
import { useSyncStore } from "./stores/sync";

const { message } = useToast();
const settings = useSettingsStore();

inputManager.start();
watchEffect(() =>
  inputManager.configure({
    keymap: settings.keymap,
    swapButtons: settings.swapButtons,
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
useSyncStore().start();
setUpAndroid(useDialogs().alert);
setUpShortcuts();

watch(useRouter().currentRoute, () => {
  // leaving a screen while typing would keep the keyboard open
  document.activeElement?.blur?.();
  // a link can open a game at any time, also over a question
  dismissDialogs();
});

onUnmounted(() => {
  inputManager.stop?.();
  stopDevice();
  window.removeEventListener("pointerdown", onPointer, true);
});
</script>
