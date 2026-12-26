<template>
  <div
    class="fixed inset-0 z-[300] flex justify-center p-4"
    :class="dialog.kind === 'choose' ? 'is-sheet items-end sm:items-center' : 'items-center'"
    role="dialog"
    aria-modal="true"
    :aria-label="dialog.title"
    @click.self="cancel"
  >
    <div
      ref="root"
      class="dialog-panel w-full max-w-sm max-h-full overflow-y-auto overscroll-contain no-scrollbar rounded-2xl glass-panel p-5 touch-pan-y mb-[env(safe-area-inset-bottom)]"
      :class="{ 'opacity-0': covered }"
      @touchstart.passive="onTouchStart"
      @touchmove="onTouchMove"
      @touchend="onTouchEnd"
      @touchcancel="onTouchEnd"
    >
      <div class="flex items-center gap-3" :class="{ 'mb-4': dialog.kind === 'choose' }">
        <img v-if="dialog.image" :src="dialog.image" alt="" class="h-14 rounded-md pixelated" />
        <div class="min-w-0">
          <h2 class="text-lg font-bold text-white break-words">{{ dialog.title }}</h2>
          <p v-if="dialog.message" class="text-white/50 text-sm mt-1 whitespace-pre-line break-words">
            {{ dialog.message }}
          </p>
        </div>
      </div>

      <div v-if="dialog.kind === 'choose'" class="flex flex-col gap-1.5">
        <button
          v-for="option in dialog.options"
          :key="option.label"
          data-nav
          :data-nav-start="option.isChosen ? 'always' : undefined"
          :aria-current="option.isChosen || undefined"
          class="press press-wide flex items-center justify-between gap-3 text-left px-4 rounded-xl active:bg-white/20"
          :class="[
            option.danger ? 'text-red-400' : 'text-white',
            option.isChosen ? 'bg-purple-500/30' : 'bg-white/5',
            option.preview ? 'py-2' : 'py-3',
          ]"
          @click="pick($event, option)"
        >
          <span class="font-medium">{{ option.label }}</span>
          <component :is="option.preview" v-if="option.preview" />
          <span v-if="option.hint" class="text-xs text-white/40">{{ option.hint }}</span>
        </button>
        <button data-nav class="dialog-button mt-1.5" @click="cancel">Cancel</button>
      </div>

      <form v-else class="mt-5" @submit.prevent="accept">
        <input
          v-if="dialog.kind === 'prompt'"
          ref="field"
          v-model="text"
          type="text"
          data-nav
          autocomplete="off"
          autocapitalize="off"
          class="w-full bg-black/30 border border-white/10 rounded-xl p-3 mb-5 text-base text-white focus:border-purple-500 focus:outline-none"
        />
        <div class="flex justify-end gap-3">
          <button v-if="dialog.cancel" type="button" data-nav class="dialog-button" @click="cancel">
            {{ dialog.cancel }}
          </button>
          <button
            type="submit"
            data-nav
            data-nav-start
            :class="dialog.danger ? 'dialog-button-danger' : 'dialog-button-primary'"
          >
            {{ dialog.action }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useNavigation } from "../../composables/useNavigation";
import { isCalm, Spring } from "../../motion/spring";

const props = defineProps({
  dialog: { type: Object, required: true },
  // another dialog lies on top of it
  covered: Boolean,
});
const root = ref(null);
const field = ref(null);
const text = ref(props.dialog.value || "");

const cancel = () => props.dialog.close(props.dialog.kind === "confirm" ? false : null);
const accept = () => props.dialog.close(props.dialog.kind === "prompt" ? text.value : true);

function pick({ currentTarget }, option) {
  currentTarget.setAttribute("data-chosen", "");
  root.value.setAttribute("data-picked", "");
  props.dialog.close(option.value);
}

// a sheet can be pulled down and away, like the ones of the system
const isSheet = () => props.dialog.kind === "choose" && window.matchMedia("(max-width: 639px)").matches;
const dim = () => document.querySelector(".dialog-dim");
let pull = null;
let spring = null;

/** How far below its place the sheet is. Upwards it only gives a little. */
function place(y) {
  const panel = root.value;
  if (!panel) return;
  panel.style.translate = `0 ${y}px`;
}

function onTouchStart(e) {
  if (!isSheet() || e.touches.length > 1) return (pull = null);
  spring ??= new Spring(0, place);
  const at = spring.value;
  spring.stop();
  const { clientY } = e.touches[0];
  pull = { from: clientY - at, start: clientY, isPulling: at !== 0, track: [[e.timeStamp, clientY]] };
}

function onTouchMove(e) {
  if (!pull) return;
  const panel = root.value;
  const { clientY } = e.touches[0];
  if (!pull.isPulling) {
    const moved = clientY - pull.start;
    // scrolling comes first, only what is at its top can be pulled
    const canPull = moved > 0 ? panel.scrollTop <= 0 : panel.scrollHeight <= panel.clientHeight;
    if (!canPull) return (pull = null);
    if (e.cancelable) e.preventDefault();
    if (Math.abs(moved) < 6) return;
    pull.isPulling = true;
    pull.from += moved;
    dim().style.transition = "none";
  }
  if (e.cancelable) e.preventDefault();
  pull.track.push([e.timeStamp, clientY]);
  while (pull.track.length > 2 && e.timeStamp - pull.track[0][0] > 80) pull.track.shift();
  const moved = clientY - pull.from;
  spring.set(moved >= 0 ? moved : (moved * 60) / (120 - moved));
  dim().style.opacity = 1 - Math.min(1, Math.max(0, moved) / panel.offsetHeight);
}

function onTouchEnd(e) {
  const was = pull;
  pull = null;
  if (!was?.isPulling) {
    if (spring?.value) spring.to(0);
    return;
  }
  // no click on what the finger happens to be on
  if (e.cancelable) e.preventDefault();
  const panel = root.value;
  const [first, from] = was.track[0];
  const [last, to] = was.track[was.track.length - 1];
  // a finger that rests before it lets go has no speed
  const velocity = e.timeStamp - last < 80 && last > first ? ((to - from) / (last - first)) * 1000 : 0;
  const isAway =
    e.type === "touchend" && spring.value > 0 && (velocity > 500 || (spring.value > panel.offsetHeight * 0.4 && velocity > -200));
  dim().style.transition = "";
  dim().style.opacity = "";
  if (!isAway) return spring.to(0, velocity);
  if (!isCalm()) {
    panel.classList.add("is-thrown");
    spring.to(panel.offsetHeight + window.innerHeight - panel.offsetTop - panel.offsetHeight + 8, Math.max(velocity, 900));
  }
  cancel();
}

useNavigation(root, { onBack: cancel });
onBeforeUnmount(() => {
  // it can be closed under the finger, by the keyboard or a link
  if (!pull?.isPulling) return;
  dim().style.transition = "";
  dim().style.opacity = "";
});
onMounted(() => {
  const panel = root.value;
  const { from } = props.dialog;
  // offsets leave out the transform it starts with
  if (from && !isSheet()) panel.style.transformOrigin = `${from.x - panel.offsetLeft}px ${from.y - panel.offsetTop}px`;
  field.value?.focus();
  field.value?.select();
});
</script>
