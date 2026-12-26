<template>
  <main ref="root" :class="{ arrive: arriving }" class="fixed inset-0 bg-screen overflow-y-auto overscroll-contain no-scrollbar touch-pan-y">
    <div class="max-w-2xl mx-auto px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+3rem)]">
      <ScreenHeader title="Play time" />

      <p v-if="problem" class="appear text-center text-white/40 py-20">{{ problem }}</p>
      <div v-else-if="loaded && !games.length" class="appear text-center py-20">
        <p class="text-white/60">Nothing here yet</p>
        <p class="text-xs text-white/40 mt-2">Play a game and its time shows up here. It stays on this device.</p>
      </div>
      <div v-else-if="loaded" class="stagger" :class="{ 'first-time': arriving }">
        <section class="mb-8">
          <div class="flex items-baseline justify-between gap-4 mb-3 mx-1">
            <h2 class="text-xs font-bold text-white/40 uppercase tracking-widest">This week</h2>
            <span class="text-sm font-medium tabular-nums" data-testid="week-total">{{ duration(weekCount) }}</span>
          </div>
          <ol class="grid grid-cols-7 gap-1 p-3 rounded-xl glass">
            <li v-for="(day, i) in bars" :key="day.day" class="flex flex-col items-center gap-1.5 min-w-0" :aria-label="day.about">
              <span class="h-4 text-[10px] text-white/60 whitespace-nowrap" aria-hidden="true">{{ day.value }}</span>
              <span class="w-full h-24 flex items-end justify-center" aria-hidden="true">
                <span
                  class="bar w-full max-w-8 rounded-t-md"
                  :class="day.ms ? 'bg-purple-500' : 'bg-white/10'"
                  :style="{ height: day.height, animationDelay: `${i * 30}ms` }"
                ></span>
              </span>
              <span class="text-[10px] uppercase text-white/40" aria-hidden="true">{{ day.name }}</span>
            </li>
          </ol>
        </section>

        <section class="mb-8">
          <div class="flex items-baseline justify-between gap-4 mb-3 mx-1">
            <h2 class="text-xs font-bold text-white/40 uppercase tracking-widest">All time</h2>
            <span class="text-sm font-medium tabular-nums">{{ duration(totalCount) }}</span>
          </div>
          <ul class="stagger space-y-3">
            <li v-for="(game, i) in games" :key="game.id">
              <button
                data-nav
                :data-nav-start="i === 0 ? '' : undefined"
                :data-played="game.id"
                class="press press-wide w-full flex items-center gap-4 p-3 rounded-xl glass text-left active:bg-white/10"
                @click="play(game)"
              >
                <img
                  v-if="game.cover"
                  :src="game.cover"
                  alt=""
                  loading="lazy"
                  class="w-12 h-[60px] shrink-0 rounded-lg object-cover opacity-0 transition-opacity duration-300"
                  @load="$event.target.classList.remove('opacity-0')"
                />
                <span v-else class="w-12 h-[60px] shrink-0 rounded-lg bg-white/5 flex items-center justify-center text-pico font-pico font-pico-center text-white/20">
                  {{ game.name.slice(0, 2) }}
                </span>
                <span class="flex-1 min-w-0">
                  <span class="block font-medium line-clamp-2 break-words">{{ game.name }}</span>
                  <span v-if="!game.isHere" class="block text-xs text-white/40 mt-1">Not in your library</span>
                </span>
                <span class="shrink-0 text-sm text-white/60">{{ duration(game.ms) }}</span>
              </button>
            </li>
          </ul>
        </section>

        <button
          data-nav
          class="press press-wide w-full p-4 rounded-xl border text-left font-medium text-red-400 bg-red-500/10 border-red-500/20 active:bg-red-500/20"
          @click="deleteAll"
        >
          Delete play times
        </button>
      </div>
    </div>
  </main>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useArrival } from "../components/ui/lists";
import ScreenHeader from "../components/ui/ScreenHeader.vue";
import { useCountUp } from "../components/ui/useCountUp";
import { useDialogs } from "../composables/useDialogs";
import { useGameActions } from "../composables/useGameActions";
import { useGoBack } from "../composables/useGoBack";
import { useNavigation } from "../composables/useNavigation";
import { useToast } from "../composables/useToast";
import { library } from "../library/library";
import { nameFromFile } from "../library/names";
import { duration, playTime } from "../services/playTime";

const root = ref(null);
const loaded = ref(false);
const problem = ref("");
const games = ref([]);
const week = ref({ total: 0, days: [] });
const total = ref(0);
const weekCount = useCountUp(() => week.value.total);
const totalCount = useCountUp(() => total.value);
const arriving = useArrival(2);
const actions = useGameActions();
const { confirm } = useDialogs();
const { showToast } = useToast();
useNavigation(root, { onBack: useGoBack() });

// seven of them fit next to each other on the smallest screen
function short(ms) {
  if (!ms) return "";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return minutes ? `${minutes}m` : "<1m";
  return `${Math.floor(minutes / 6) / 10}h`;
}

const bars = computed(() => {
  const most = Math.max(...week.value.days.map((d) => d.ms), 1);
  return week.value.days.map(({ day, ms }) => {
    const date = new Date(`${day}T12:00`);
    const named = (weekday) => date.toLocaleDateString("en", { weekday });
    return {
      day,
      ms,
      name: named("short"),
      value: short(ms),
      about: `${named("long")}: ${duration(ms)}`,
      height: ms ? `${Math.max((ms / most) * 100, 4)}%` : "2px",
    };
  });
});

async function show() {
  week.value = playTime.thisWeek(Date.now());
  total.value = playTime.total();
  const found = playTime.games();
  // only does something in the browser
  for (const { id } of found) await library.loadWebCover(id).catch(() => {});
  games.value = found.map(({ id, ms }) => {
    const game = library.find(id);
    return { id, ms, isHere: !!game, name: game?.name || nameFromFile(id), cover: game?.cover };
  });
}

onMounted(async () => {
  try {
    await Promise.all([library.init(), playTime.load()]);
    await show();
    loaded.value = true;
  } catch (e) {
    console.error("[play time] could not load", e);
    problem.value = "Your play times could not be read.";
  }
});

function play({ id, isHere }) {
  if (isHere) actions.play(id);
  else showToast("Add this game to your library first");
}

async function deleteAll() {
  const yes = await confirm({
    title: "Delete play times?",
    message: "The hours of every game are removed from this device. Your games and saves are kept.",
    action: "Delete",
    danger: true,
  });
  if (!yes) return;
  await playTime.reset();
  await show();
  showToast("Play times deleted");
}
</script>

<style>
/* the bars grow out of the ground, once */
.first-time .bar {
  animation: bar-grow var(--move) backwards;
}
@keyframes bar-grow {
  from {
    clip-path: inset(100% 0 0 0 round 6px 6px 0 0);
  }
  to {
    clip-path: inset(0 0 0 0 round 6px 6px 0 0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .first-time .bar {
    animation: none;
  }
}
</style>
