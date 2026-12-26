<template>
  <div
    ref="root"
    class="arrive fixed inset-0 z-[200] bg-screen touch-pan-y"
    role="dialog"
    aria-modal="true"
    aria-label="Add games from a list"
  >
    <div
      class="h-full max-w-2xl mx-auto flex flex-col pl-[calc(env(safe-area-inset-left)+1rem)] pr-[calc(env(safe-area-inset-right)+1rem)] pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]"
    >
      <header class="shrink-0 mb-3">
        <h1 class="font-pico text-white text-pico-lg">{{ heading }}</h1>
        <div v-if="stage === 'choose'" class="appear flex items-center justify-between gap-2 mt-2">
          <p class="text-sm text-white/50">{{ chosen.size }} of {{ links.length }}</p>
          <div class="flex gap-2">
            <button data-nav class="dialog-button" @click="selectAll">Select all</button>
            <button data-nav class="dialog-button" @click="chosen.clear()">None</button>
          </div>
        </div>
      </header>

      <ul v-if="stage === 'choose'" class="stagger flex-1 min-h-0 overflow-y-auto no-scrollbar touch-pan-y space-y-2 p-1.5">
        <li v-for="link in links" :key="link.url">
          <button
            data-nav
            role="checkbox"
            :aria-checked="chosen.has(link.url)"
            :disabled="known.has(link.url)"
            class="press press-wide w-full flex items-center gap-3 px-3 py-2.5 rounded-xl glass text-left active:bg-white/10 disabled:opacity-50"
            @click="toggle(link.url)"
          >
            <span
              class="w-6 h-6 shrink-0 rounded-md border flex items-center justify-center transition-colors"
              :class="chosen.has(link.url) ? 'bg-purple-500 border-purple-500' : 'border-white/20'"
            >
              <svg v-if="chosen.has(link.url)" class="w-4 h-4" :class="{ 'check-pop': touched.has(link.url) }" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <span class="min-w-0 flex-1">
              <span class="block font-medium text-sm break-words">{{ link.title }}</span>
              <span v-if="link.hint" class="block text-xs text-white/40 break-words">{{ link.hint }}</span>
            </span>
            <span v-if="known.has(link.url)" class="shrink-0 text-xs text-white/60">In library</span>
          </button>
        </li>
      </ul>

      <div v-else-if="stage === 'run'" class="appear flex-1 min-h-0 flex flex-col justify-center gap-3 text-center" role="status">
        <p class="text-white/50 text-sm">{{ Math.min(state.done + 1, state.total) }} of {{ state.total }}</p>
        <p :key="state.current?.url" class="appear font-medium break-words line-clamp-2">{{ state.current?.title }}</p>
        <div class="h-2 rounded-full bg-white/10 overflow-hidden">
          <div class="progress h-full bg-purple-500" :style="{ transform: `scaleX(${state.done / state.total})` }"></div>
        </div>
      </div>

      <div v-else class="appear flex-1 min-h-0 overflow-y-auto no-scrollbar touch-pan-y p-1.5">
        <!-- all of it worked, or at least some -->
        <svg v-if="state.added" class="check-pop w-9 h-9 mb-3 p-1.5 rounded-full bg-purple-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
        </svg>
        <p class="font-medium">{{ summary }}</p>
        <p v-if="note" class="mt-1 text-sm text-white/50">{{ note }}</p>
        <ul v-if="state.failed.length" class="stagger mt-4 space-y-2">
          <!-- can be focused, so a gamepad can scroll the list -->
          <li v-for="{ link, reason } in state.failed" :key="link.url" data-nav tabindex="0" class="px-3 py-2.5 rounded-xl glass">
            <span class="block font-medium text-sm break-words">{{ link.title }}</span>
            <span class="block text-xs text-red-400 break-words">{{ reason }}</span>
          </li>
        </ul>
      </div>

      <footer class="shrink-0 flex justify-end gap-3 mt-3">
        <template v-if="stage === 'choose'">
          <button data-nav class="dialog-button" @click="emit('close')">Cancel</button>
          <button data-nav data-nav-start class="dialog-button-primary disabled:opacity-40" :disabled="!chosen.size" @click="add">
            {{ chosen.size === 1 ? "Add 1 game" : `Add ${chosen.size} games` }}
          </button>
        </template>
        <button
          v-else-if="stage === 'run'"
          data-nav
          data-nav-start
          class="dialog-button disabled:opacity-40"
          :disabled="isStopping"
          @click="cancel"
        >
          {{ isStopping ? "Stopping..." : "Cancel" }}
        </button>
        <template v-else>
          <button v-if="state.failed.length" data-nav class="dialog-button" @click="job.retry()">Try again</button>
          <button data-nav data-nav-start class="dialog-button-primary" @click="emit('close')">Done</button>
        </template>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onUnmounted, reactive, ref, shallowRef, watch } from "vue";
import { useNavigation } from "../../composables/useNavigation";
import { inputManager } from "../../input/InputManager";
import { createListImport } from "../../services/linkList";

const props = defineProps({
  /** { url, title, hint }[] from findLinks */
  links: { type: Array, required: true },
  /** (url, link) => Promise, throws when the game could not be added */
  addLink: { type: Function, required: true },
  /** (url, link) => whether that game is in the library already */
  isKnown: { type: Function, required: true },
});
const emit = defineEmits(["close"]);

const known = new Set(props.links.filter((l) => props.isKnown(l.url, l)).map((l) => l.url));
const chosen = reactive(new Set());
const selectAll = () => props.links.forEach((l) => known.has(l.url) || chosen.add(l.url));
selectAll();
// only what is ticked by hand pops, not all of them at once
const touched = reactive(new Set());

const toggle = (url) => {
  touched.add(url);
  chosen.has(url) ? chosen.delete(url) : chosen.add(url);
};

let job = null;
const state = shallowRef(null);
const isStopping = ref(false);
const stage = computed(() => (!state.value ? "choose" : state.value.status === "running" ? "run" : "done"));

function add() {
  job = createListImport({
    links: props.links.filter((l) => chosen.has(l.url)),
    addLink: props.addLink,
    onChange: (next) => (state.value = next),
  });
  job.start();
}

function cancel() {
  isStopping.value = true;
  job.cancel();
}

const heading = computed(() => ({ choose: "Add games", run: "Adding", done: "Finished" })[stage.value]);
const count = (n) => `${n} game${n === 1 ? "" : "s"}`;
const summary = computed(() => {
  const { added, failed } = state.value;
  return `Added ${count(added)}${failed.length ? `, ${failed.length} failed` : ""}`;
});
const note = computed(() => {
  const { status, untried } = state.value;
  if (status === "offline") return `Stopped because there seems to be no connection. ${count(untried)} not tried yet.`;
  if (status === "cancelled") return `Cancelled. ${count(untried)} not added.`;
  return "";
});

const root = ref(null);
const { focus, first } = useNavigation(root, {
  onBack() {
    if (stage.value !== "run") emit("close");
    else if (!isStopping.value) cancel();
  },
});
watch(stage, async () => {
  isStopping.value = false;
  await nextTick();
  // the focused button is gone with the old page
  if (inputManager.device !== "touch") focus(first());
});

onUnmounted(() => job?.cancel());
</script>

<style>
.progress {
  transform-origin: left;
  transition: transform var(--move);
}
.check-pop {
  animation: check-pop var(--pop);
}
@keyframes check-pop {
  from {
    opacity: 0;
    scale: 0.3;
  }
}
</style>
