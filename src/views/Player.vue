<template>
  <div
    ref="root"
    class="fixed inset-0 bg-black text-white overflow-hidden touch-none overscroll-none select-none flex flex-col items-center"
    :class="isTall && settingsPage ? 'pt-[max(env(safe-area-inset-top),30px)]' : rootClass"
  >
    <!-- a square as large as fits is kept free for the game, wherever the player has moved it -->
    <div class="relative shrink-0" :style="{ width: `${side}px`, height: `${side}px` }">
      <div class="absolute bg-black" :style="pictureStyle" data-testid="picture">
        <div ref="stage" class="absolute inset-0" data-testid="stage"></div>
        <CrtScreen
          v-if="isRunning"
          :key="own.shader"
          :look="own.shader"
          :source="game.session.value?.canvas"
          :on-draw="game.onDraw"
          :tape="game.tape"
        />
        <div
          class="absolute inset-0"
          data-testid="picture-touch"
          @pointerdown="onGameTouch"
          @pointermove="onGameTouch"
          @pointerup="onGameTouch"
          @pointercancel="onGameTouch"
          @touchstart.prevent
        ></div>

        <MouseCursor v-if="isCursorOn" ref="cursor" :width="picture.width" :height="picture.height" :at="trackpad" />

        <!-- the label of the cover fills the square until the game is there, see flight.js -->
        <Transition name="handover">
          <div
            v-if="status === 'starting' || status === 'failed'"
            class="absolute inset-0 bg-black overflow-hidden flex flex-col items-center justify-center gap-5 p-8 text-center"
            data-testid="loading"
          >
            <img
              v-if="cover"
              :src="cover"
              alt=""
              class="cover-label absolute max-w-none pixelated"
              :class="{ invisible: isFlying, 'opacity-25': status === 'failed' }"
            />
            <p v-if="status === 'failed'" class="relative text-sm text-white/80">{{ error }}</p>
            <p v-else-if="downloading" class="absolute bottom-3 text-pico-sm font-pico bg-black/70 px-2 py-1 rounded">Downloading</p>
          </div>
        </Transition>
        <Transition name="label">
          <p
            v-if="isRunning && downloading"
            class="absolute top-2 right-2 text-pico-sm font-pico bg-black/70 px-2 py-1 rounded pointer-events-none"
          >
            Downloading
          </p>
        </Transition>
        <Transition name="label">
          <p
            v-if="isRunning && !rewindAt && (fastHeld || isSpeedShown)"
            class="winding absolute top-2 left-2 text-pico-sm font-pico bg-black/70 px-2 py-1 rounded pointer-events-none"
            data-testid="winding"
          >
            {{ fastHeld || speed > 1 ? ">>" : "<<" }}
          </p>
        </Transition>
        <Transition name="label">
          <p
            v-if="rewindAt && !rewindAt.isReleased && !isRewindOpen"
            class="winding absolute top-2 left-2 text-pico-sm font-pico bg-black/70 px-2 py-1 rounded pointer-events-none"
            data-testid="rewinding"
          >
            &lt;&lt; {{ rewindAt.seconds.toFixed(1) }}
          </p>
        </Transition>
      </div>
    </div>

    <!-- below the game, or on top of it in landscape -->
    <div
      v-if="!settings.hideControls"
      ref="deck"
      class="[transition:opacity_var(--fade)]"
      :class="[controlsClass, { 'opacity-0': !isPortrait && hasButtons && !editing && !settingsPage }]"
    >
      <TouchControls
        ref="controls"
        :game="cart"
        :is-portrait="isPortrait"
        :is-editing="!!editing"
        :moved="moved"
        :players="settings.touchPlayers"
        :shoulders="shoulders"
        :picture="stage"
        :picture-at="picture"
        :trackpad="trackpad"
        :trackpad-mode="trackpadMode"
        @swap="isPadAside = !isPadAside"
        @menu="openMenu"
        @rewind="holdRewind"
        @fast="fastHeld = $event"
        @game-touch="onGameTouch"
      />
      <ControlsEditor
        v-if="editing === 'controls' && controls?.places"
        :key="layout"
        :game="cart"
        :places="controls.places"
        :size="controls.size"
        :moved="moved"
        @change="moved = $event"
        @reset="moved = {}"
        @done="editing = ''"
      />
    </div>
    <button
      v-else-if="!hasButtons"
      aria-label="Menu"
      class="absolute top-[max(env(safe-area-inset-top),8px)] right-[max(env(safe-area-inset-right),8px)] w-11 h-11 rounded-full glass-button flex items-center justify-center text-white/60"
      @click="openMenu"
    >
      <svg class="w-4 h-4" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2h3v12H3zM10 2h3v12h-3z" /></svg>
    </button>

    <RewindPanel
      v-if="rewindAt && isRewindOpen"
      :position="rewindAt"
      :below="isPortrait && !settings.hideControls ? picture.y + picture.height / 2 : 0"
      @go="rewind.slideTo($event)"
      @move="rewind.slideBy($event)"
      @done="closeRewind()"
      @cancel="closeRewind({ cancel: true })"
    />
    <PictureEditor
      v-if="editing === 'picture'"
      v-model:picture="picture"
      v-model:is-stretchable="isStretchable"
      :screen="screen"
      :home="home"
      @reset="resetPicture"
      @done="editing = ''"
    />

    <PauseMenu
      v-if="isMenuOpen && !settingsPage && !isRewindOpen"
      :game-id="cart"
      :speed="speed"
      :has-others="!isTest && store.all.length > 1"
      :has-page="!!page"
      :can-save="!isTest"
      :can-undo="canUndoLoad"
      :can-rewind="canRewind"
      :together="!hosting.isAvailable ? '' : !hosting.room.value ? 'off' : hosting.guests.value ? `${hosting.guests.value} joined` : 'on'"
      @resume="closeMenu"
      @save="save"
      @load="load"
      @undo="undoLoad"
      @rewind="openRewind"
      @restart="restart"
      @exit="exit"
      @speed="speed = $event"
      @paste="paste"
      @gif="shareGif"
      @screenshot="shareScreenshot"
      @together="togglePlayingTogether"
      @page="openPage"
      @switch="switchGame"
      @settings="openSettings"
      @tap-button="setTapButton"
      :tap-button="tapButton"
      :mouse-control="mouseControl"
      @mouse-control="setMouseControl"
      :start-at="menuStart"
    />
    <GameSettings
      v-if="settingsPage && !editing"
      :page="settingsPage"
      :game="cart"
      :is-tall="isTall"
      :side="side"
      :tap-button="tapButton"
      :mouse-control="mouseControl"
      :is-cursor-shown="isCursorWanted"
      @mouse-control="setMouseControl"
      @tap-button="setTapButton"
      @open="settingsPage = $event"
      @back="leaveSettingsPage"
      @load="load"
      @move-controls="editing = 'controls'"
      @move-picture="editing = 'picture'"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { onBeforeRouteLeave, useRouter } from "vue-router";
import CrtScreen from "../components/player/CrtScreen.vue";
import ControlsEditor from "../components/player/ControlsEditor.vue";
import GameSettings from "../components/player/GameSettings.vue";
import MouseCursor from "../components/player/MouseCursor.vue";
import PictureEditor from "../components/player/PictureEditor.vue";
import PauseMenu from "../components/player/PauseMenu.vue";
import RewindPanel from "../components/player/RewindPanel.vue";
import TouchControls from "../components/player/TouchControls.vue";
import { TEST_CART } from "../cart/testCart";
import { useDialogs } from "../composables/useDialogs";
import { useHosting } from "../composables/useHosting";
import { usePlayLayout } from "../composables/usePlayLayout";
import { useToast } from "../composables/useToast";
import { useGame } from "../engine/useGame";
import { inputManager } from "../input/InputManager";
import { TapMouse } from "../input/TapMouse";
import { LEFT_CLICK, RIGHT_CLICK, Trackpad } from "../input/Trackpad";
import { library } from "../library/library";
import { stemOf } from "../library/names";
import { flight, grab } from "../motion/flight";
import { pageOf } from "../services/deepLinks";
import { picker } from "../services/picker";
import { share } from "../services/share";
import { useLibraryStore } from "../stores/library";
import { useSettingsStore } from "../stores/settings";
import { leaveBehind } from "../motion/ghost";
import { countSession } from "../services/review";
import { haptics } from "../utils/haptics";
import { ImpactStyle } from "@capacitor/haptics";

const props = defineProps({
  cart: { type: String, default: "" },
  // save state to continue from
  state: { type: String, default: "" },
});

const router = useRouter();
const store = useLibraryStore();
const settings = useSettingsStore();
const { choose } = useDialogs();
const { showToast } = useToast();

let isLeaving = false;
const root = ref(null);
const stage = ref(null);
const controls = ref(null);
const deck = ref(null);
const isMenuOpen = ref(false);
// "controls" or "picture" while the player moves them
const editing = ref("");
// going back with the slider, from the menu
const isRewindOpen = ref(false);
// the page of the settings that is open over the game, empty if none
const settingsPage = ref("");
const menuStart = ref("");
const isTest = computed(() => props.cart === TEST_CART);
const page = computed(() => {
  const game = library.find(props.cart);
  return game ? pageOf(game) : null;
});
const cover = computed(() => library.coverOf(props.cart));

const game = useGame(stage, {
  onFrame: () => inputManager.poll(),
  onQuit: () => exit(),
  onCrash: () => askAfterFailure(),
  onNotice: showToast,
  onProblem: showProblem,
});
const { status, error, downloading, isRunning, speed, fastHeld, canUndoLoad, rewind } = game;
const { position: rewindAt, canRewind } = rewind;

// the settings in effect for this game
const own = computed(() => settings.forGame(props.cart));
// ------------------------------------------------------------------ mouse

// "left" or "right" in a game that reads the mouse
const mouse = computed(() => game.session.value?.launch.mouse ?? null);
const mouseControl = computed(() => (mouse.value ? (settings.mouseControl[props.cart] ?? "tap") : ""));
// the normal buttons are back for now, see the switch of the touch controls
const isPadAside = ref(false);
const trackpadMode = computed(() => {
  if (mouseControl.value !== "trackpad") return "";
  return isPadAside.value ? "off" : "on";
});

const {
  isPortrait,
  isTall,
  layout,
  screen,
  side,
  home,
  picture,
  pictureStyle,
  isStretchable,
  resetPicture,
  hasButtons,
  moved,
  rootClass,
  controlsClass,
} = usePlayLayout(
  root,
  () => props.cart,
  () => trackpadMode.value,
);

const cursor = ref(null);
// a gamepad moved the mouse, without a trackpad
const isStickUsed = ref(false);
// if our cursor belongs over this game: by itself only if it draws none
const isCursorWanted = computed(() => settings.mouseCursor[props.cart] ?? !!game.session.value?.launch.noCursor);
const isCursorOn = computed(
  () =>
    !!mouse.value &&
    isRunning.value &&
    !isMenuOpen.value &&
    !rewindAt.value &&
    (trackpadMode.value === "on" || isStickUsed.value) &&
    isCursorWanted.value,
);

function sendMouse(x, y, buttons) {
  // nothing is held down while the game stands or goes back
  const isAway = isMenuOpen.value || !!rewindAt.value;
  game.session.value?.setMouse(x, y, isAway ? 0 : buttons);
  cursor.value?.move(x, y);
}

const trackpad = new Trackpad(sendMouse, {
  speed: () => settings.trackpadSpeed,
  onFeel: () => haptics.impact(ImpactStyle.Light),
});
const letGoOfMouse = () => {
  tapMouse.reset();
  trackpad.reset();
  controls.value?.releaseMouse();
};

function setMouseControl(value) {
  letGoOfMouse();
  isPadAside.value = false;
  settings.mouseControl = { ...settings.mouseControl, [props.cart]: value };
  if (value !== "trackpad" || settings.trackpadHint) return;
  settings.trackpadHint = true;
  showToast("Tap to click, two fingers for right click", { duration: 4000 });
}

/** What a gamepad does to the mouse: its right stick, R1 and L1. */
const canSteer = () => !!mouse.value && isRunning.value && !isMenuOpen.value && !rewindAt.value;
function onStick(x, y) {
  if (!canSteer()) return;
  if (x || y) isStickUsed.value = true;
  trackpad.stick(x, y, performance.now());
}
function onClick(button, isHeld) {
  if (!isHeld) return trackpad.release(button, `pad${button}`);
  if (!canSteer()) return;
  isStickUsed.value = true;
  trackpad.press(button, `pad${button}`);
}

// switched off in the settings, they fade instead of being gone
watch(() => settings.hideControls, (hide) => hide && leaveBehind(deck.value, "looks-out"));

// ------------------------------------------------------- playing together

const hosting = useHosting();
game.onDraw(hosting.draw);
const gameName = computed(() => library.find(props.cart)?.name || (isTest.value ? "Test cart" : "PICO-8"));
watch([gameName, isMenuOpen], ([name, isPaused]) => hosting.room.value?.setInfo({ game: name, isPaused }));

async function togglePlayingTogether() {
  if (hosting.room.value) return hosting.close();
  await hosting.open(gameName.value);
  hosting.room.value?.setInfo({ isPaused: isMenuOpen.value });
}

// ------------------------------------------------------------------ input

let removeLayer = null;

function onKey(e) {
  // only for carts that ask for a keyboard
  if (game.session.value?.launch.devkit) game.session.value.key(e.type, e);
}

const tapMouse = new TapMouse((x, y, buttons) => {
  trackpad.place(x, y);
  sendMouse(x, y, buttons);
});
// 1 left or 2 right in a game that reads the mouse, else 0
const tapButton = computed(() => {
  if (!mouse.value) return 0;
  return settings.tapButtons[props.cart] ?? (mouse.value === "right" ? 2 : 1);
});
const setTapButton = (button) => (settings.tapButtons = { ...settings.tapButtons, [props.cart]: button });

function onGameTouch(e) {
  const session = game.session.value;
  if (!session || !isRunning.value || isMenuOpen.value) return;
  session.unlockAudio();
  const rect = stage.value.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * 128;
  const y = ((e.clientY - rect.top) / rect.height) * 128;
  const isHeld = e.type === "pointerdown" || e.type === "pointermove";
  // a real mouse says itself where it is and which button is down
  if (e.pointerType === "mouse") {
    trackpad.place(x, y);
    return sendMouse(x, y, isHeld ? e.buttons & 3 : 0);
  }
  if (e.type === "pointerdown") isStickUsed.value = false;
  // with the trackpad the picture is more of it. taps beside it are no touches of it
  if (trackpadMode.value === "on") {
    const isInside = x >= 0 && x <= 128 && y >= 0 && y <= 128;
    if (e.type === "pointerdown" && isInside) trackpad.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    else if (e.type === "pointermove") trackpad.move(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    else if (e.type !== "pointerdown") trackpad.up(e.pointerId, e.timeStamp, e.type === "pointercancel");
    return;
  }
  if (e.type === "pointerdown") tapMouse.down(e.pointerId, x, y, tapButton.value || 1, !!tapButton.value);
  else if (e.type === "pointermove") tapMouse.move(e.pointerId, x, y);
  else tapMouse.up(e.pointerId);
}
const unlock = () => game.session.value?.unlockAudio();

onMounted(() => {
  removeLayer = inputManager.addGameLayer({
    onButtons: (masks) => game.session.value?.setButtons(masks),
    onKey,
    onEvent(event) {
      if (event === "menu") openMenu();
      if (event === "fast-on") fastHeld.value = true;
      if (event === "fast-off") fastHeld.value = false;
      // in games that are typed into, backspace is only that
      if (event === "rewind-on" && !(game.session.value?.launch.devkit && inputManager.device === "keyboard")) holdRewind(true);
      if (event === "rewind-off") holdRewind(false);
      if (event.startsWith("click-")) onClick(LEFT_CLICK, event === "click-on");
      if (event.startsWith("altclick-")) onClick(RIGHT_CLICK, event === "altclick-on");
    },
    wantsMouse: () => !!mouse.value && isRunning.value,
    onStick,
  });
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("touchend", unlock, true);
  window.addEventListener("keydown", unlock, true);
  // whatever is held when the app is left or turned is let go of
  window.addEventListener("blur", letGoOfMouse);
  window.addEventListener("resize", letGoOfMouse);
  document.addEventListener("visibilitychange", letGoOfMouse);
  store.setQuiet(true);
});

onUnmounted(() => {
  letGoOfMouse();
  window.removeEventListener("blur", letGoOfMouse);
  window.removeEventListener("resize", letGoOfMouse);
  document.removeEventListener("visibilitychange", letGoOfMouse);
  removeLayer?.();
  window.removeEventListener("pointerdown", unlock, true);
  window.removeEventListener("touchend", unlock, true);
  window.removeEventListener("keydown", unlock, true);
  store.setQuiet(false);
});

// ------------------------------------------------------------------- game

/** False once a link opened another game, while a question about this one was open. */
const isCurrent = (cart) => router.currentRoute.value.query.cart === cart;

async function start() {
  if (!props.cart) return router.replace("/");
  isLeaving = false;
  letGoOfMouse();
  trackpad.place(64, 64);
  isPadAside.value = isStickUsed.value = false;
  isMenuOpen.value = false;
  isRewindOpen.value = false;
  editing.value = "";
  settingsPage.value = "";
  menuStart.value = "";
  await library.init();
  await game.open(props.cart, { state: props.state || undefined });
  if (status.value === "failed") askAfterFailure();
}
const isFlying = ref(false);
/** The cover comes to the square, from its card if it was opened there. */
async function land() {
  // the layout has measured the screen by then
  await nextTick();
  const landed = stage.value && flight.arrive(stage.value.parentElement, props.cart, cover.value);
  isFlying.value = !!landed;
  await landed;
  isFlying.value = false;
}
onMounted(() => {
  start();
  land();
});
watch(isRunning, (is) => is && flight.ready());

/** The last picture stays, to go back into its card. */
function depart() {
  if (!stage.value) return;
  flight.depart(stage.value.parentElement, props.cart, cover.value, grab(game.session.value?.canvas));
}
/** The menu fades over the picture that flies home, which comes out from under it. */
function uncover() {
  const menu = root.value?.querySelector('[data-testid="pause-menu"]');
  const ghost = leaveBehind(menu, "menu-closing");
  if (!ghost) return;
  // out of the way before the picture is far
  Object.assign(ghost.style, { position: "fixed", zIndex: "61", animationDuration: "0.13s", animationTimingFunction: "ease-out" });
  document.body.append(ghost);
  menu.style.visibility = "hidden";
}
// also left by the back button of the browser, or a link
onBeforeRouteLeave(() => {
  if (!isLeaving) depart();
});
watch(() => [props.cart, props.state], ([cart]) => cart && start());

async function askAfterFailure() {
  const { cart } = props;
  const action = await choose({
    title: "This game does not work right now",
    message: error.value,
    options: [{ label: "Try again", value: "retry" }],
  });
  if (!isCurrent(cart)) return;
  if (action === "retry") start();
  else exit();
}

let isShowingProblem = false;
async function showProblem(text) {
  if (isShowingProblem) return;
  isShowingProblem = true;
  const { cart } = props;
  const action = await choose({
    title: "The cart stopped with an error",
    message: text,
    options: [
      { label: "Restart", value: "restart" },
      { label: "Exit", value: "exit" },
    ],
  });
  isShowingProblem = false;
  if (!isCurrent(cart)) return;
  if (action === "restart") restart();
  if (action === "exit") exit();
}
function exit() {
  if (isLeaving) return;
  isLeaving = true;
  if (isRunning.value && !isTest.value) countSession(game.playedFor());
  depart();
  uncover();
  game.leave();
  const { back } = window.history.state || {};
  if (back && !back.startsWith("/play")) router.back();
  else router.replace("/");
}

// ------------------------------------------------------------------- menu

function openMenu() {
  if (!isRunning.value) {
    if (status.value === "starting") exit();
    return;
  }
  if (isMenuOpen.value || isRewindOpen.value) return;
  rewind.cancel();
  letGoOfMouse();
  menuStart.value = "";
  game.session.value.pause("menu");
  isMenuOpen.value = true;
}

function closeMenu() {
  isMenuOpen.value = false;
  settingsPage.value = "";
  game.session.value?.resume("menu");
}

async function save() {
  try {
    const slot = await game.saveState();
    haptics.success();
    showToast(`Saved in slot ${slot}`);
    closeMenu();
  } catch (e) {
    console.error("[player] saving failed", e);
    haptics.error();
    showToast("Saving failed. Is there enough space?");
  }
}

async function load({ file }) {
  try {
    await game.loadState(file);
    haptics.success();
    showToast("Loaded. Undo it in the menu");
    closeMenu();
  } catch (e) {
    console.error("[player] loading failed", e);
    haptics.error();
    showToast(/newer version/.test(e.message) ? e.message : "This save could not be loaded");
  }
}

async function undoLoad() {
  try {
    await game.undoLoad();
    haptics.success();
    // in place of the message that offered it
    showToast("Load undone");
    closeMenu();
  } catch (e) {
    console.error("[player] undoing failed", e);
    haptics.error();
    showToast("The load could not be undone");
  }
}

async function restart() {
  isMenuOpen.value = false;
  trackpad.place(64, 64);
  await game.restart();
  if (status.value === "failed") askAfterFailure();
}

function switchGame(where) {
  const other =
    where === "random" ? store.random(props.cart) : store.neighbour(props.cart, where === "next" ? 1 : -1);
  if (!other) return;
  const last = grab(game.session.value?.canvas);
  flight.swap(stage.value.parentElement, last, library.coverOf(other.id), where === "previous" ? -1 : 1);
  game.leave();
  // replace, so that leaving always goes back to the library
  router.replace({ name: "player", query: { cart: other.id } });
}

async function paste() {
  const { text } = await picker.clipboard().catch(() => ({}));
  if (!text) return showToast("There is no text to paste");
  closeMenu();
  game.session.value.paste(text);
}

function shareGif() {
  closeMenu();
  game.session.value.saveGif();
}

async function shareScreenshot() {
  await share
    .dataUrl(`${stemOf(props.cart)}.png`, game.session.value.screenshot(8))
    .catch(() => showToast("The picture could not be shared"));
}

// the game stays paused, and is saved like whenever the app is left
const openPage = () => window.open(page.value, "_system");

// a speed that was chosen is told for a moment, whenever the game goes on
const isSpeedShown = ref(false);
let speedTimer = null;
watch([speed, isMenuOpen], ([times, isPaused]) => {
  clearTimeout(speedTimer);
  isSpeedShown.value = times !== 1 && !isPaused;
  if (isSpeedShown.value) speedTimer = setTimeout(() => (isSpeedShown.value = false), 1200);
});
onUnmounted(() => clearTimeout(speedTimer));

// ------------------------------------------------------------------ rewind

const shoulders = computed(() => (settings.rewind ? ["rewind", "fast"] : ["fast"]));

function holdRewind(isHeld) {
  if (!isHeld) return rewind.release();
  if (!isRunning.value || isMenuOpen.value || isRewindOpen.value) return;
  letGoOfMouse();
  rewind.hold();
}

function openRewind() {
  if (rewind.open()) isRewindOpen.value = true;
}

/** Cancelling goes back to the menu, where it was opened. */
async function closeRewind(options) {
  if (options?.cancel) rewind.cancel();
  else await rewind.finish();
  isRewindOpen.value = false;
  menuStart.value = "Rewind";
  if (!options?.cancel) closeMenu();
}
// it can also end by itself, when it does not work any more
watch(rewindAt, (at) => !at && (isRewindOpen.value = false));

// ---------------------------------------------------------------- settings

function openSettings() {
  menuStart.value = "Settings";
  settingsPage.value = "main";
}
const PARENT_PAGE = { input: "controls", saves: "games" };
function leaveSettingsPage() {
  const page = settingsPage.value;
  settingsPage.value = page === "main" ? "" : PARENT_PAGE[page] || "main";
}
</script>

<style scoped>
/* the label of a cart picture, filling the square */
.cover-label {
  width: 125%;
  height: 160.15625%;
  left: -12.5%;
  top: -18.75%;
}
/* the touch controls come up as the game's screen appears */
:deep([data-control]) {
  animation: come-up var(--move) backwards;
}
@keyframes come-up {
  from {
    translate: 0 36px;
  }
}
/* as soon as the button is let go */
.winding.label-leave-active {
  transition: opacity 0.3s ease-out;
}
.winding.label-leave-to {
  scale: none;
}
.handover-enter-active {
  transition: opacity var(--fade);
}
.handover-leave-active {
  transition: opacity 0.22s ease-out;
}
.handover-enter-from,
.handover-leave-to {
  opacity: 0;
}
</style>
