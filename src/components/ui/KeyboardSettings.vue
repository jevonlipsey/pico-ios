<template>
  <div :class="{ arrive: arriving }">
    <div class="stagger space-y-4">
      <div v-for="action in ACTIONS" :key="action.bit" class="p-4 rounded-xl glass">
        <h2 class="font-medium mb-3">{{ action.name }}</h2>
        <TransitionGroup tag="div" name="chip" class="relative flex flex-wrap gap-2" @before-leave="holdPlace">
          <button
            v-for="code in settings.keysFor(action.bit)"
            :key="code"
            data-nav
            class="press flex items-center gap-2 px-3 py-1.5 bg-white/10 rounded-full text-sm"
            :aria-label="`Remove ${keyName(code)}`"
            @click="settings.unbindKey(code, action.bit)"
          >
            <span class="font-mono">{{ keyName(code) }}</span><span class="text-white/40">✕</span>
          </button>
          <button
            key="add"
            data-nav
            class="press px-3 py-1.5 border border-dashed border-white/25 rounded-full text-sm text-white/70 active:bg-white/10"
            :aria-label="`Add a key for ${action.name}`"
            @click="listen(action)"
          >
            + Add key
          </button>
        </TransitionGroup>
      </div>
    </div>
    <button data-nav class="dialog-button w-full mt-8" @click="reset">Restore defaults</button>

    <!-- over the whole screen, also from inside a panel with a blurred background -->
    <Teleport to="body">
      <Transition name="veil" @before-leave="retire">
        <div v-if="waiting" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center" @click="stopListening">
          <div class="veil-box text-center text-white">
            <!-- a key that waits to be pressed -->
            <div class="listening w-14 h-14 mx-auto mb-5 rounded-xl border-2 border-purple-500 bg-purple-500/20"></div>
            <p class="text-lg font-medium mb-2">Press a key for {{ shown }}</p>
            <p class="text-xs text-white/50">Escape or a tap cancels</p>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup>
import { onUnmounted, ref } from "vue";
import { useDialogs } from "../../composables/useDialogs";
import { PicoButton } from "../../input/buttons";
import { inputManager } from "../../input/InputManager";
import { useSettingsStore } from "../../stores/settings";
import { holdPlace, retire, useArrival } from "./lists";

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

const arriving = useArrival(2);
const waiting = ref(null);
// stays while the question fades
const shown = ref("");
let removeLayer = null;

function listen(action) {
  waiting.value = action;
  shown.value = action.name;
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

<style>
.veil-enter-active,
.veil-leave-active {
  transition: opacity var(--fade);
}
.veil-leave-active {
  pointer-events: none;
}
.veil-enter-active .veil-box {
  transition: transform var(--pop);
}
.veil-enter-from,
.veil-leave-to {
  opacity: 0;
}
.veil-enter-from .veil-box {
  transform: scale(0.9);
}
.listening {
  animation: listening 1.6s ease-in-out infinite;
}
@keyframes listening {
  50% {
    opacity: 0.45;
    scale: 0.9;
  }
}
@media (prefers-reduced-motion: reduce) {
  .listening {
    animation: none;
  }
  .veil-enter-from .veil-box {
    transform: none;
  }
}
</style>
