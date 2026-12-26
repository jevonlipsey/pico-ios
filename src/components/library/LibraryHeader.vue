<template>
  <!-- stays while the games scroll below it. a little of its space at the top goes first -->
  <header
    ref="bar"
    data-nav-bar
    class="sticky -top-4 z-20 mb-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] low:pt-[calc(env(safe-area-inset-top)+1.75rem)] pb-4 low:pb-3 pl-[max(env(safe-area-inset-left),1.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)]"
    data-testid="library-header"
  >
    <span
      aria-hidden="true"
      class="over absolute inset-x-0 top-4 -bottom-3.5 -z-10 bg-screen bg-screen-bar pointer-events-none"
      :class="{ 'opacity-0': !isOver }"
    ></span>
    <div class="max-w-7xl mx-auto px-2 flex flex-col gap-4 low:flex-row low:flex-wrap low:items-center low:gap-3">
      <div class="flex justify-between items-center low:contents">
        <div class="min-w-0 low:mr-2">
          <h1 class="font-pico text-white text-pico-lg md:text-pico-xl">Library</h1>
          <p class="text-xs font-medium text-white/40 tracking-wider uppercase mt-1 truncate">
            {{ count }} {{ count === 1 ? "Cartridge" : "Cartridges" }}
          </p>
        </div>
        <div class="flex shrink-0 gap-2 [@media(min-width:410px)]:gap-3 low:order-2">
          <!-- there is no room for four on the narrowest screens, so there it takes the place of one -->
          <Transition name="to-top">
            <button
              v-if="isFar"
              data-nav
              aria-label="Back to top"
              class="w-11 h-11 rounded-full glass-button flex items-center justify-center"
              @click="$emit('top')"
            >
              <svg class="w-5 h-5 text-white/80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 20V4m-7 7l7-7 7 7" />
              </svg>
            </button>
          </Transition>
          <button
            v-for="action in actions"
            :key="action.label"
            data-nav
            :aria-label="action.label"
            class="w-11 h-11 rounded-full glass-button flex items-center justify-center"
            :class="{ '[@media(max-width:385px)]:hidden': isFar && action.run === openBbs }"
            @click="action.run"
          >
            <svg class="w-5 h-5 text-white/80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                v-for="d in action.icon"
                :key="d"
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                :d="d"
              />
            </svg>
          </button>
        </div>
      </div>

      <div class="flex gap-3 low:order-1 low:flex-1 low:min-w-0">
        <label class="group relative flex-1 min-w-0">
          <svg class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40 transition group-focus-within:text-purple-400 group-focus-within:scale-110" viewBox="0 0 20 20" fill="currentColor">
            <path
              fill-rule="evenodd"
              clip-rule="evenodd"
              d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z"
            />
          </svg>
          <input
            ref="search"
            v-model="store.query"
            data-nav
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            aria-label="Search"
            placeholder="Search cartridges..."
            class="block w-full pl-10 pr-3 py-2.5 border border-white/10 rounded-xl bg-white/5 text-base text-white placeholder-white/30 transition-colors focus:outline-none focus:border-purple-500/70 focus:bg-white/10 appearance-none"
            @click="search.focus()"
            @keydown.enter="search.blur()"
          />
        </label>
        <button
          data-nav
          class="flex items-center gap-2 shrink-0 glass-button text-white py-2.5 px-4 rounded-xl text-sm"
          @click="chooseOrder"
        >
          {{ ORDERS.find((o) => o.value === store.sortBy).label }}
          <svg class="h-4 w-4 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      <div v-if="store.folders.length" class="overflow-x-auto no-scrollbar -mx-2 -my-1 px-2 py-1 touch-pan-x low:order-3 low:basis-full">
        <div ref="chips" class="relative flex gap-2 w-max">
          <!-- white behind the chosen folder, it slides from one to the next -->
          <span aria-hidden="true" class="chosen absolute inset-0 bg-white pointer-events-none" :style="chosen"></span>
          <button
            v-for="name in ['', ...store.folders]"
            :key="name"
            data-nav
            :data-chosen="store.folder === name ? '' : undefined"
            class="press relative shrink-0 px-4 py-2 rounded-full text-sm border border-white/10"
            :class="store.folder === name ? 'text-black' : 'bg-white/5 text-white/70'"
            @click="store.folder = name"
          >
            {{ name || "All" }}
          </button>
        </div>
      </div>
    </div>
  </header>
</template>

<script setup>
import { computed, onActivated, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useDialogs } from "../../composables/useDialogs";
import { openBbs, useImport } from "../../composables/useImport";
import { useLibraryStore } from "../../stores/library";

defineProps({
  // there are games behind it
  isOver: Boolean,
  // the top is far enough away for a button to get there
  isFar: Boolean,
});
defineEmits(["top"]);

const store = useLibraryStore();
const router = useRouter();
const { choose } = useDialogs();
const { openImportMenu } = useImport();
const search = ref(null);
const count = computed(() => store.games.length);

// its height, for what must not end up behind it
const bar = ref(null);
let observer = null;
onMounted(() => {
  observer = new ResizeObserver(() => bar.value?.parentElement.style.setProperty("--bar", `${bar.value.offsetHeight - 16}px`));
  observer.observe(bar.value);
});
onUnmounted(() => observer?.disconnect());

const chips = ref(null);
const chosen = ref({ clipPath: "inset(0 100% 0 0)" });
/** Cuts the white down to the chip that is chosen. */
function markChosen() {
  const chip = chips.value?.querySelector("[data-chosen]");
  if (!chip) return;
  const right = chips.value.offsetWidth - chip.offsetLeft - chip.offsetWidth;
  chosen.value = { clipPath: `inset(0 ${right}px 0 ${chip.offsetLeft}px round 999px)` };
}
watch([() => store.folder, () => store.folders.join("/")], markChosen, { flush: "post" });
onMounted(markChosen);
onActivated(markChosen);

const ORDERS = [
  { label: "Recent", value: "lastPlayed" },
  { label: "Name", value: "name" },
  { label: "Newest", value: "newest" },
  { label: "Oldest", value: "oldest" },
  { label: "Most played", value: "playCount" },
];
async function chooseOrder() {
  const order = await choose({
    title: "Sort by",
    options: ORDERS.map((o) => ({ ...o, hint: o.value === store.sortBy ? "current" : "" })),
  });
  if (order) store.sortBy = order;
}

const actions = [
  { label: "Add games", run: openImportMenu, icon: ["M12 4v16m8-8H4"] },
  {
    label: "Browse the BBS",
    run: openBbs,
    icon: [
      "M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9",
    ],
  },
  {
    label: "Settings",
    run: () => router.push("/settings"),
    icon: [
      "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z",
      "M15 12a3 3 0 11-6 0 3 3 0 016 0z",
    ],
  },
];
</script>

<style scoped>
/* the games fade out before they are behind it */
.over {
  transition: opacity var(--fade);
  -webkit-mask-image: linear-gradient(#000 calc(100% - 14px), transparent);
  mask-image: linear-gradient(#000 calc(100% - 14px), transparent);
}
.to-top-enter-active {
  transition: opacity var(--fade), scale var(--pop);
}
.to-top-leave-active {
  transition: opacity var(--out), scale var(--out);
}
.to-top-enter-from,
.to-top-leave-to {
  opacity: 0;
  scale: 0.5;
}
.chosen {
  transition: clip-path var(--move);
}
</style>
