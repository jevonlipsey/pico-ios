<template>
  <header class="relative z-20 flex flex-col gap-5 mb-8 px-2">
    <div class="flex justify-between items-center">
      <div>
        <h1 class="font-pico-crisp text-white drop-shadow-md text-[clamp(1.5rem,5vw,3rem)]">Library</h1>
        <p class="text-xs font-medium text-white/40 tracking-wider uppercase mt-1">
          {{ count }} {{ count === 1 ? "Cartridge" : "Cartridges" }}
        </p>
      </div>
      <div class="flex gap-3">
        <button
          v-for="action in actions"
          :key="action.label"
          data-nav
          :aria-label="action.label"
          class="w-11 h-11 rounded-full bg-white/10 border border-white/20 flex items-center justify-center active:bg-white/20 transition-colors"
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

    <div class="flex gap-3">
      <label class="relative flex-1 min-w-0">
        <svg class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" viewBox="0 0 20 20" fill="currentColor">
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
          class="block w-full pl-10 pr-3 py-2.5 border border-white/10 rounded-xl bg-white/5 text-base text-white placeholder-white/30 focus:outline-none focus:border-purple-500/50 appearance-none"
          @click="search.focus()"
          @keydown.enter="search.blur()"
        />
      </label>
      <button
        data-nav
        class="flex items-center gap-2 shrink-0 bg-white/5 border border-white/10 text-white py-2.5 px-4 rounded-xl text-sm active:bg-white/20"
        @click="chooseOrder"
      >
        {{ ORDERS.find((o) => o.value === store.sortBy).label }}
        <svg class="h-4 w-4 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
    </div>

    <div v-if="store.folders.length" class="flex gap-2 overflow-x-auto no-scrollbar -mx-2 px-2 py-1 touch-pan-x">
      <button
        v-for="name in ['', ...store.folders]"
        :key="name"
        data-nav
        class="shrink-0 px-4 py-2 rounded-full text-sm border border-white/10"
        :class="store.folder === name ? 'bg-white text-black' : 'bg-white/5 text-white/70'"
        @click="store.folder = name"
      >
        {{ name || "All" }}
      </button>
    </div>
  </header>
</template>

<script setup>
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { useDialogs } from "../../composables/useDialogs";
import { openBbs, useImport } from "../../composables/useImport";
import { useLibraryStore } from "../../stores/library";

const store = useLibraryStore();
const router = useRouter();
const { choose } = useDialogs();
const { openImportMenu } = useImport();
const search = ref(null);
const count = computed(() => store.games.length);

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
