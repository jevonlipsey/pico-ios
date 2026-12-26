<template>
  <main
    ref="root"
    class="fixed inset-0 bg-screen overflow-y-auto overscroll-contain no-scrollbar touch-pan-y"
    data-testid="library"
    @scroll.passive="onScroll"
    @dragover.prevent="isDropping = true"
    @dragleave.self="isDropping = false"
    @drop.prevent="onDrop"
  >
    <!-- in the gap that opens above the list, see usePullToRefresh -->
    <div
      ref="spinner"
      aria-hidden="true"
      data-testid="pull-spinner"
      data-state="idle"
      class="group absolute top-[calc(env(safe-area-inset-top)+0.25rem)] left-1/2 w-7 h-7 opacity-0 pointer-events-none text-white/70 data-[state=ready]:text-purple-400 data-[state=refreshing]:text-purple-400 data-[state=done]:text-purple-400"
    >
      <svg
        class="w-full h-full -rotate-90"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
      >
        <circle cx="12" cy="12" r="9" class="opacity-20" />
        <circle cx="12" cy="12" r="9" pathLength="100" class="pull-ring" />
      </svg>
    </div>

    <div ref="content" class="relative w-full">
      <LibraryHeader :is-over="isScrolled" :is-far="isFar" @top="toTop" />

      <div class="games relative max-w-7xl mx-auto pl-[max(env(safe-area-inset-left),1.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] pb-[calc(env(safe-area-inset-bottom)+3rem)]">
        <StarterGames v-if="!store.all.length" />

        <div
          v-if="store.ready && !store.shown.length"
          class="rise flex flex-col items-center gap-3 text-center"
          :class="store.all.length || store.error ? 'py-20' : 'pb-10'"
        >
          <template v-if="store.error">
            <p class="text-white/60">{{ store.error }}</p>
            <button data-nav class="dialog-button" @click="store.load">Try again</button>
          </template>
          <template v-else-if="store.all.length">
            <p class="text-white/60">No games found</p>
            <button data-nav class="dialog-button" @click="clearFilters">Show all</button>
          </template>
          <template v-else>
            <p class="text-white/40 text-sm max-w-xs">
              Or add .p8.png carts from your files or photos, or play one from the BBS.
            </p>
            <button data-nav class="dialog-button-primary mt-3" @click="openImportMenu">Add games</button>
            <button data-nav class="dialog-button" @click="playTestCart">Try the test cart</button>
          </template>
        </div>

        <section v-for="group in groups" :key="group.name" class="mb-10">
          <h2
            v-if="group.name"
            class="text-center text-xs font-bold tracking-[0.2em] uppercase mb-6"
            :class="group.name === 'Favorites' ? 'text-pink-500' : 'text-white/30'"
          >
            {{ group.name }}
          </h2>
          <component
            :is="grid.is"
            v-bind="grid.props"
            class="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 low:grid-cols-4 low-wide:grid-cols-5 gap-5 low:gap-4"
            data-nav-list
          >
            <GameCard
              v-for="(game, index) in group.games"
              :key="game.id"
              :game="game"
              :data-nav-start="index === 0 ? '' : undefined"
              @play="play(game.id)"
              @menu="openMenu(game)"
            />
          </component>
        </section>

        <StarterGames v-if="store.all.length" />
      </div>
    </div>

    <CopiedLink />

    <div
      v-if="isDropping"
      class="fixed inset-4 z-40 rounded-3xl border-2 border-dashed border-purple-400 bg-purple-500/20 flex items-center justify-center font-pico text-pico pointer-events-none"
    >
      Drop to add
    </div>
  </main>
</template>

<script setup>
import { computed, nextTick, onActivated, onDeactivated, onMounted, ref, TransitionGroup, watch } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import CopiedLink from "../components/library/CopiedLink.vue";
import GameCard from "../components/library/GameCard.vue";
import LibraryHeader from "../components/library/LibraryHeader.vue";
import StarterGames from "../components/library/StarterGames.vue";
import { useGameActions } from "../composables/useGameActions";
import { useImport } from "../composables/useImport";
import { useNavigation } from "../composables/useNavigation";
import { usePullToRefresh } from "../composables/usePullToRefresh";
import { useToast } from "../composables/useToast";
import { isCalm } from "../motion/spring";
import { parseLink } from "../services/deepLinks";
import { readFiles } from "../services/picker";
import { maybeAskForReview } from "../services/review";
import { useLibraryStore } from "../stores/library";
import { useSyncStore } from "../stores/sync";

defineOptions({ name: "LibraryView" });

const store = useLibraryStore();
const sync = useSyncStore();
const { showToast } = useToast();
const { play, playTestCart, openMenu } = useGameActions();
const { receive, openImportMenu } = useImport();

const root = ref(null);
const content = ref(null);
const spinner = ref(null);
usePullToRefresh({ scroller: root, content, spinner }, refresh, showToast);
/** @returns {Promise<string>} what came of it */
async function refresh() {
  const before = store.all.length;
  const isRead = (await store.rescan()) !== null;
  if (sync.folder) await sync.run();
  const change = store.all.length - before;
  const games = `game${Math.abs(change) === 1 ? "" : "s"}`;
  if (!isRead) return "Your library could not be read";
  if (sync.folder && sync.problem) return sync.problem;
  if (change) return change > 0 ? `${change} new ${games}` : `${-change} ${games} removed`;
  return "Everything is up to date";
}

const groups = computed(() =>
  [
    { name: "Favorites", games: store.favorites },
    { name: store.favorites.length ? "All games" : "", games: store.others },
  ].filter((group) => group.games.length),
);

// moving cards around is measured one by one, which takes seconds for hundreds
const grid = computed(() =>
  store.all.length > 80 ? { is: "div" } : { is: TransitionGroup, props: { name: "list", tag: "div", onBeforeLeave: leaveCard } },
);

// where the cards are before the list changes: one that leaves stays there
const places = new WeakMap();
watch(groups, () => {
  if (store.all.length > 80) return;
  content.value?.querySelectorAll("[data-game]").forEach((el) =>
    places.set(el, { left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px` }),
  );
});
/** It shrinks away where it was, while the others close the gap. It is gone already. */
function leaveCard(el) {
  Object.assign(el.style, places.get(el));
  el.inert = true;
  el.setAttribute("aria-hidden", "true");
  ["data-game", "data-nav", "data-nav-start", "data-focused"].forEach((name) => el.removeAttribute(name));
}

// the first time there are games they come in one after another, never again
const stopArrival = watch(
  () => store.all.length > 0,
  async (hasGames) => {
    if (!hasGames) return;
    await nextTick();
    stopArrival?.();
    if (isCalm()) return;
    const onScreen = [...(content.value?.querySelectorAll("[data-game]") || [])].filter((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight;
    });
    const step = Math.min(20, 90 / (onScreen.length || 1));
    onScreen.forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, translate: "0 14px", scale: 0.94 },
          { opacity: 1, translate: "0 0", scale: 1 },
        ],
        { duration: 180, delay: i * step, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
      ),
    );
  },
  { immediate: true },
);

const clearFilters = () => {
  store.query = "";
  store.folder = "";
};

// the header stays at the top, and has a way back up once that is far
const isScrolled = ref(false);
const isFar = ref(false);
function onScroll() {
  const { scrollTop: top, clientHeight } = root.value;
  isScrolled.value = top > 12;
  isFar.value = top > clientHeight * 0.5;
}
const toTop = () => root.value.scrollTo({ top: 0, behavior: isCalm() ? "auto" : "smooth" });

useNavigation(root, {
  onBack: () => (store.query || store.folder ? clearFilters() : toTop()),
  on: {
    edit: (el) => {
      const game = store.shown.find((g) => g.id === el?.dataset.game);
      if (game) openMenu(game);
    },
  },
});

// ------------------------------------------------------- drop and paste

const isDropping = ref(false);
// the data is gone once the event is over, so it is read before the files
async function onDrop(e) {
  isDropping.value = false;
  const data = e.dataTransfer;
  const link = linkIn(data);
  receive(await readFiles(data.files), link);
}
async function onPaste(e) {
  const data = e.clipboardData;
  if (!data) return;
  const link = linkIn(data);
  // pasting text into the search field stays what it is
  if (!data.files.length && (e.target.closest?.("input") || !parseLink(link))) return;
  e.preventDefault();
  receive(await readFiles(data.files), link);
}
/** A list of addresses has comments in it, plain text may be just one. */
const linkIn = (data) =>
  data
    .getData("text/uri-list")
    .split(/\r?\n/)
    .find((line) => line && !line.startsWith("#")) || data.getData("text/plain");

// this screen stays alive while a game runs, but forgets where it scrolled
let scrollTop = 0;
onBeforeRouteLeave(() => {
  scrollTop = root.value.scrollTop;
});
onMounted(store.load);
onActivated(() => {
  root.value.scrollTop = scrollTop;
  window.addEventListener("paste", onPaste);
  maybeAskForReview();
});
onDeactivated(() => window.removeEventListener("paste", onPaste));
</script>

<style scoped>
/* what is moved to with a gamepad ends up below the header, not behind it */
.games :deep([data-nav]) {
  scroll-margin-top: calc(var(--bar, 0px) + 24px);
}
.list-move {
  transition: transform var(--move), scale var(--press);
}
.list-enter-active {
  transition: transform var(--pop), opacity var(--fade);
}
.list-leave-active {
  position: absolute;
  pointer-events: none;
  transition: transform var(--out), opacity var(--out);
}
.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: scale(0.8);
}
.rise {
  animation: rise 0.25s ease-out both;
}
@keyframes rise {
  from {
    opacity: 0;
    translate: 0 12px;
  }
}
</style>
