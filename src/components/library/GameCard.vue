<template>
  <button
    data-nav
    :data-game="game.id"
    :aria-label="game.version ? `${game.name}, ${game.version}` : game.name"
    class="game-card press relative aspect-[4/5] rounded-2xl text-left bg-white/5 border border-white/10 shadow-lg"
    v-on="press"
  >
    <span class="absolute inset-0 rounded-2xl overflow-hidden">
      <img
        v-if="game.cover && !isBroken"
        :src="game.cover"
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        class="w-full h-full object-cover transition-opacity duration-200"
        :class="isLoaded ? 'opacity-90' : 'opacity-0'"
        @load="onLoad"
        @error="isBroken = true"
      />
      <span v-else class="w-full h-full flex items-center justify-center text-pico-lg font-pico font-pico-center text-white/20">
        {{ game.name.slice(0, 2) }}
      </span>
      <span
        data-name
        class="absolute bottom-0 inset-x-0 px-2.5 pb-2.5 pt-10 bg-gradient-to-t from-black/90 via-black/70 to-transparent text-white font-medium text-xs sm:text-sm leading-tight"
      >
        <span class="line-clamp-2 break-words">{{ game.name }}</span>
        <span v-if="game.version" class="block text-[10px] sm:text-xs font-normal text-white/50">{{ game.version }}</span>
      </span>
    </span>
    <span
      v-if="game.isFavorite"
      data-heart
      class="absolute -top-2 -right-2 rounded-full p-1.5 shadow-lg bg-pink-500 text-white"
      aria-hidden="true"
    >
      <svg class="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
        <path
          fill-rule="evenodd"
          clip-rule="evenodd"
          d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z"
        />
      </svg>
    </span>
  </button>
</template>

<script>
// pictures that were shown once are there at once, on a card that is made anew
const seen = new Set();
</script>

<script setup>
import { ref, watch } from "vue";
import { useLongPress } from "../../composables/useLongPress";

const props = defineProps({ game: { type: Object, required: true } });
const emit = defineEmits(["play", "menu"]);

const isBroken = ref(false);
// the picture fades in once it is there, instead of popping up
const isLoaded = ref(seen.has(props.game.cover));
function onLoad() {
  isLoaded.value = true;
  seen.add(props.game.cover);
}
watch(() => props.game.cover, () => (isBroken.value = false));
const press = useLongPress({ onTap: () => emit("play"), onHold: () => emit("menu") });
</script>

<style scoped>
.game-card {
  --give: 0.94;
  scroll-margin: 110px 0 60px;
  -webkit-touch-callout: none;
  touch-action: pan-y;
}
/* what a gamepad or keyboard is on comes a little forward */
.game-card[data-focused]:not([data-pressed]) {
  scale: 1.06;
}
:root[data-input="touch"] .game-card[data-focused]:not(:active),
:root[data-input="mouse"] .game-card[data-focused]:not(:active) {
  scale: 1;
}
</style>
