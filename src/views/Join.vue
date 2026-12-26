<template>
  <div
    ref="root"
    class="fixed inset-0 text-white overflow-hidden overscroll-none select-none flex flex-col items-center"
    :class="isPlaying ? ['bg-black touch-none', rootClass] : 'bg-screen'"
  >
    <template v-if="isPlaying">
      <div class="relative shrink-0" :style="{ width: `${side}px`, height: `${side}px` }">
        <div class="absolute bg-black" :style="pictureStyle">
          <canvas ref="canvas" width="128" height="128" class="absolute inset-0 w-full h-full pixelated" data-testid="guest-picture"></canvas>
          <CrtScreen v-if="settings.shader !== 'off'" :key="settings.shader" :look="settings.shader" :source="canvas" :on-draw="onDraw" />
          <Transition name="fade">
            <p v-if="info.isPaused" class="absolute inset-0 bg-black/60 flex items-center justify-center font-pico text-pico" data-testid="guest-paused">
              Paused
            </p>
          </Transition>
        </div>
      </div>
      <div
        v-if="!settings.hideControls"
        class="[transition:opacity_var(--fade)]"
        :class="[controlsClass, { 'opacity-0': !isPortrait && hasButtons }]"
      >
        <TouchControls :is-portrait="isPortrait" :moved="moved" :picture="canvas" :picture-at="picture" @menu="askToLeave" />
      </div>
      <button
        v-else-if="!hasButtons"
        aria-label="Menu"
        class="absolute top-[max(env(safe-area-inset-top),8px)] right-[max(env(safe-area-inset-right),8px)] w-11 h-11 rounded-full glass-button flex items-center justify-center text-white/60"
        @click="askToLeave"
      >
        <svg class="w-4 h-4" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2h3v12H3zM10 2h3v12h-3z" /></svg>
      </button>
    </template>

    <main v-else ref="list" :class="{ arrive: arriving }" class="w-full h-full max-w-2xl px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] overflow-y-auto no-scrollbar">
      <ScreenHeader title="Join a game" />
      <TransitionGroup tag="div" name="row" class="relative flex flex-col gap-3" @before-leave="holdPlace">
        <button
          v-for="host in hosts"
          :key="host.id"
          data-nav
          class="press press-wide w-full flex items-center justify-between p-4 rounded-xl glass active:bg-white/10 text-left"
          :disabled="!!joining"
          @click="join(host)"
        >
          <span class="font-medium">{{ host.name }}</span>
          <RollText class="text-sm text-white/40" :text="joining === host.id ? 'Joining...' : 'Join'" />
        </button>
      </TransitionGroup>
      <p :key="problem" class="appear text-sm text-white/40 mt-6 leading-relaxed">
        {{ problem || "Searching nearby. On the other device, start a game and turn on Play together in the pause menu, under More." }}
      </p>
      <p class="text-sm text-white/40 mt-3 leading-relaxed">
        Both devices need Wi-Fi or Bluetooth turned on. The sound comes from the device that runs the game.
      </p>
    </main>
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from "vue";
import CrtScreen from "../components/player/CrtScreen.vue";
import TouchControls from "../components/player/TouchControls.vue";
import { holdPlace, useArrival } from "../components/ui/lists";
import RollText from "../components/ui/RollText.vue";
import ScreenHeader from "../components/ui/ScreenHeader.vue";
import { useDialogs } from "../composables/useDialogs";
import { useGoBack } from "../composables/useGoBack";
import { useNavigation } from "../composables/useNavigation";
import { usePlayLayout } from "../composables/usePlayLayout";
import { useToast } from "../composables/useToast";
import { inputManager } from "../input/InputManager";
import { GuestSeat } from "../nearby/GuestSeat";
import { SIZE } from "../nearby/protocol";
import { nearby } from "../nearby/transport";
import { useSettingsStore } from "../stores/settings";

const settings = useSettingsStore();
const { confirm } = useDialogs();
const { showToast } = useToast();
const goBack = useGoBack();

const arriving = useArrival(2);
const root = ref(null);
const list = ref(null);
const canvas = ref(null);
const hosts = ref([]);
const joining = ref("");
const isPlaying = ref(false);
const problem = ref("");
const info = ref({});
const { isPortrait, side, picture, pictureStyle, hasButtons, moved, rootClass, controlsClass } = usePlayLayout(root);
useNavigation(list, { onBack: goBack });

let search = null;
let seat = null;
let removeLayer = null;
let isGone = false;

async function startSearch() {
  try {
    const found = await nearby.browse((all) => (hosts.value = all));
    if (isGone || isPlaying.value) found.close();
    else search = found;
  } catch (e) {
    console.error("[nearby] could not search", e);
    problem.value = "Searching did not work. Allow Pocket8 to use the local network in the Settings app.";
  }
}
function stopSearch() {
  search?.close();
  search = null;
  hosts.value = [];
}

async function join(host) {
  joining.value = host.id;
  const mine = new GuestSeat(nearby, { onPicture: draw, onInfo, onClose: () => leave("The game is over") });
  seat = mine;
  try {
    await mine.join(host.id);
    if (isGone) return mine.leave();
    stopSearch();
    isPlaying.value = true;
    removeLayer = inputManager.addGameLayer({
      // whoever plays here is one player there
      onButtons: (masks) => mine.setButtons(masks.reduce((all, mask) => all | mask, 0)),
      onEvent: (event) => event === "menu" && askToLeave(),
    });
  } catch (e) {
    console.error("[nearby] could not join", e);
    showToast("Joining did not work");
  } finally {
    joining.value = "";
  }
}

function onInfo(news) {
  if (news.isFull) return leave("This game has no free player");
  if (news.player !== info.value.player) showToast(`You are player ${news.player + 1}`);
  info.value = news;
}

const listeners = new Set();
function onDraw(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function draw(rgba) {
  if (!canvas.value) return;
  canvas.value.getContext("2d").putImageData(new ImageData(rgba, SIZE, SIZE), 0, 0);
  listeners.forEach((listener) => listener(canvas.value));
}

function leave(why) {
  seat?.leave();
  seat = null;
  removeLayer?.();
  removeLayer = null;
  if (isPlaying.value) startSearch();
  isPlaying.value = false;
  info.value = {};
  if (why) showToast(why);
}

let isAsking = false;
async function askToLeave() {
  if (isAsking) return;
  isAsking = true;
  const yes = await confirm({ title: "Leave this game?", message: "The others can keep playing.", action: "Leave" });
  isAsking = false;
  if (yes && isPlaying.value) leave();
}

onMounted(() => {
  if (nearby) startSearch();
  else problem.value = "Playing together does not work on this device yet.";
});
onUnmounted(() => {
  isGone = true;
  stopSearch();
  seat?.leave();
  removeLayer?.();
});
</script>
