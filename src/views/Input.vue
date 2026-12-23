<template>
  <main ref="root" class="fixed inset-0 bg-oled-dark overflow-y-auto overscroll-contain no-scrollbar touch-pan-y">
    <div class="max-w-xl mx-auto px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+3rem)]">
      <ScreenHeader title="Keyboard" />
      <div class="space-y-4">
        <div v-for="action in ACTIONS" :key="action.bit" class="p-4 bg-white/5 rounded-xl border border-white/10">
          <h2 class="font-medium mb-3">{{ action.name }}</h2>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="code in settings.keysFor(action.bit)"
              :key="code"
              data-nav
              class="flex items-center gap-2 px-3 py-1.5 bg-white/10 rounded-full text-sm"
              :aria-label="`Remove ${keyName(code)}`"
              @click="settings.unbindKey(code, action.bit)"
            >
              <span class="font-mono">{{ keyName(code) }}</span><span class="text-white/40">✕</span>
            </button>
            <button
              data-nav
              class="px-3 py-1.5 border border-dashed border-white/25 rounded-full text-sm text-white/70 active:bg-white/10"
              :aria-label="`Add a key for ${action.name}`"
              @click="listen(action)"
            >
              + Add key
            </button>
          </div>
        </div>
      </div>
      <button data-nav class="dialog-button w-full mt-8" @click="reset">Restore defaults</button>
    </div>

    <div v-if="waiting" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center" @click="stopListening">
      <div class="text-center">
        <p class="text-lg font-medium mb-2">Press a key for {{ waiting.name }}</p>
        <p class="text-xs text-white/50">Escape or a tap cancels</p>
      </div>
    </div>
  </main>
</template>

<script setup>
import { onUnmounted, ref } from "vue";
import ScreenHeader from "../components/ui/ScreenHeader.vue";
import { useDialogs } from "../composables/useDialogs";
import { useGoBack } from "../composables/useGoBack";
import { useNavigation } from "../composables/useNavigation";
import { PicoButton } from "../input/buttons";
import { inputManager } from "../input/InputManager";
import { useSettingsStore } from "../stores/settings";

const NAMES = {
  LEFT: "Left",
  RIGHT: "Right",
  UP: "Up",
  DOWN: "Down",
  O: "Button O",
  X: "Button X",
  PAUSE: "Pause",
};
const ACTIONS = Object.entries(PicoButton).map(([key, bit]) => ({ bit, name: NAMES[key] }));
const keyName = (code) => code.replace(/^(Key|Digit)/, "").replace(/^Arrow/, "Arrow ");

const settings = useSettingsStore();
const { choose, confirm } = useDialogs();
const root = ref(null);
useNavigation(root, { onBack: useGoBack() });

const waiting = ref(null);
let removeLayer = null;

function listen(action) {
  waiting.value = action;
  // keep the key from also moving around this screen
  removeLayer = inputManager.addLayer((event) => event === "back" && stopListening());
  window.addEventListener("keydown", onKey, true);
}
function stopListening() {
  waiting.value = null;
  window.removeEventListener("keydown", onKey, true);
  removeLayer?.();
  removeLayer = null;
}
onUnmounted(stopListening);

async function onKey(e) {
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat) return;
  const { bit } = waiting.value;
  stopListening();
  if (e.code === "Escape" || !e.code) return;

  const used = settings.buttonsOf(e.code).filter((name) => PicoButton[name] !== bit);
  let keep = false;
  if (used.length) {
    const answer = await choose({
      title: `${keyName(e.code)} is already used`,
      message: `It presses ${used.map((name) => NAMES[name]).join(" and ")}.`,
      options: [
        { label: "Replace", value: "replace" },
        { label: "Press both", value: "keep" },
      ],
    });
    if (!answer) return;
    keep = answer === "keep";
  }
  settings.bindKey(e.code, bit, { keep });
}

async function reset() {
  if (await confirm({ title: "Restore the default keys?", action: "Restore" })) settings.resetKeymap();
}
</script>
