<template>
  <section v-if="games.length" class="mb-10 mx-auto max-w-2xl low:max-w-4xl" data-testid="starters">
    <div class="text-center mb-6">
      <h2 class="font-pico font-pico-center text-pico text-white">{{ isEmpty ? "No games yet" : "More free games" }}</h2>
      <p class="mt-2 text-sm text-white/50">{{ isEmpty ? "Here are some free ones. Tap to play." : "Tap to download and play." }}</p>
    </div>
    <div class="grid grid-cols-3 low:grid-cols-5 gap-4 sm:gap-6" data-nav-list>
      <button
        v-for="(game, index) in games"
        :key="game.id"
        data-nav
        :data-nav-start="isEmpty && index === 0 ? '' : undefined"
        :data-starter="game.id"
        :aria-label="`${game.name} by ${game.author}`"
        :aria-busy="loading === game.id"
        class="press min-w-0 self-start rounded-2xl text-left"
        :class="{ 'opacity-40': loading && loading !== game.id }"
        @click="start(game, $event)"
      >
        <span data-face class="relative block aspect-square rounded-2xl overflow-hidden border border-white/10 shadow-lg">
          <img
            :src="game.cover"
            alt=""
            draggable="false"
            class="w-full h-full pixelated transition-opacity duration-200"
            :class="{ 'opacity-0': !loaded.has(game.id) }"
            @load="loaded.add(game.id)"
          />
          <Transition name="busy">
            <span v-if="loading === game.id" class="absolute inset-0 bg-black/60 flex items-center justify-center">
              <span class="ring w-9 h-9 rounded-full border-[3px] border-white/20 border-t-white animate-spin"></span>
            </span>
          </Transition>
        </span>
        <span class="block mt-2 px-0.5 text-[11px] sm:text-sm font-medium leading-tight tracking-tight sm:tracking-normal">{{ game.name }}</span>
        <span class="block px-0.5 mt-0.5 text-[10px] sm:text-xs leading-tight text-white/40">{{ game.author }}</span>
      </button>
    </div>
    <p class="mt-6 text-center text-[11px] text-white/30">
      Shared by their authors on the PICO-8 BBS under
      <a :href="LICENSE" target="_blank" data-nav class="underline whitespace-nowrap rounded">CC BY-NC-SA 4.0</a>
    </p>
    <div v-if="!isEmpty" class="mt-4 text-center">
      <button data-nav class="dialog-button" @click="settings.hideStarters = true">Hide these</button>
    </div>
  </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useGameActions } from "../../composables/useGameActions";
import { useImport } from "../../composables/useImport";
import { library } from "../../library/library";
import { LICENSE, STARTERS } from "../../library/starters";
import { flight } from "../../motion/flight";
import { useLibraryStore } from "../../stores/library";
import { useSettingsStore } from "../../stores/settings";

const store = useLibraryStore();
const settings = useSettingsStore();
const { play } = useGameActions();
const { addFromBbs } = useImport();

const isEmpty = computed(() => !store.all.length);
/** Until there is a small library, however it came together. */
const games = computed(() => {
  if (!store.ready || store.error || store.query || store.folder) return [];
  if (!isEmpty.value && (settings.hideStarters || store.all.length >= STARTERS.length)) return [];
  return STARTERS.filter((game) => !library.findBbs(game.id));
});

const loading = ref("");
const loaded = reactive(new Set());
// where the picture of the one that was tapped is, until the list changes
let picture = null;
let rect = null;
const measure = () => picture?.isConnected && (rect = picture.getBoundingClientRect());
watch(() => store.all.length, measure, { flush: "sync" });

async function start({ id, name, author, cover }, e) {
  if (loading.value) return;
  loading.value = id;
  picture = e.currentTarget.querySelector("[data-face]");
  rect = null;
  try {
    const added = await addFromBbs(id, { title: name, author });
    if (!added) return;
    await library.loadWebCover(added).catch(() => {});
    measure();
    flight.fromFace(added, cover, rect);
    await play(added, { isFlying: true });
  } finally {
    loading.value = "";
    picture = null;
  }
}
</script>

<style scoped>
/* the ring grows out of the darkened picture */
.busy-enter-active,
.busy-leave-active {
  transition: opacity var(--fade);
}
.busy-enter-active .ring,
.busy-leave-active .ring {
  transition: scale var(--pop);
}
.busy-enter-from,
.busy-leave-to {
  opacity: 0;
}
.busy-enter-from .ring,
.busy-leave-to .ring {
  scale: 0.4;
}
</style>
