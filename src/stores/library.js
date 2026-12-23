import { defineStore, storeToRefs } from "pinia";
import { computed, ref, shallowRef } from "vue";
import { App } from "@capacitor/app";
import { library } from "../library/library";
import { matchesSearch } from "../library/names";
import { useSettingsStore } from "./settings";

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

const ORDERS = {
  lastPlayed: (a, b) => b.lastPlayed - a.lastPlayed || b.mtime - a.mtime || byName(a, b),
  name: byName,
  newest: (a, b) => b.mtime - a.mtime || byName(a, b),
  oldest: (a, b) => a.mtime - b.mtime || byName(a, b),
  playCount: (a, b) => b.playCount - a.playCount || byName(a, b),
};

export const useLibraryStore = defineStore("library", () => {
  const all = shallowRef([]);
  const ready = ref(false);
  const error = ref("");
  const query = ref("");
  const folder = ref("");
  const { sortBy } = storeToRefs(useSettingsStore());
  // reading carts in the background makes running games stutter
  let quiet = false;

  const folders = computed(() =>
    [...new Set(all.value.map((g) => g.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
  );
  const games = computed(() =>
    all.value
      .filter((g) => !folder.value || g.folder === folder.value)
      .filter((g) => matchesSearch(g, query.value))
      .sort(ORDERS[sortBy.value]),
  );
  const favorites = computed(() => games.value.filter((g) => g.isFavorite));
  const others = computed(() => games.value.filter((g) => !g.isFavorite));
  // in the order they are on screen
  const shown = computed(() => [...favorites.value, ...others.value]);

  const refresh = () => {
    all.value = library.games();
    if (folder.value && !folders.value.includes(folder.value)) folder.value = "";
  };
  library.onChange(refresh);
  // files may have been added or deleted in the Files app
  App.addListener("appStateChange", ({ isActive }) => isActive && ready.value && !quiet && rescan());

  async function load() {
    try {
      await library.init();
      error.value = "";
      refresh();
    } catch (e) {
      console.error("[library] could not load", e);
      error.value = "Your library could not be read.";
      return;
    } finally {
      ready.value = true;
    }
    rescan();
  }

  /** Looks for changes in the folder. Errors only matter when asked for. */
  async function rescan() {
    try {
      const count = await library.scan();
      inspect();
      return count;
    } catch (e) {
      console.error("[library] scan failed", e);
      return null;
    }
  }

  let inspecting = false;
  async function inspect() {
    if (inspecting || quiet) return;
    inspecting = true;
    try {
      await loadCovers();
      await library.inspectNew(() => quiet);
    } catch (e) {
      console.error("[library] inspecting failed", e);
    } finally {
      inspecting = false;
    }
  }

  // only does something in the browser
  async function loadCovers() {
    if (library.coverRoot) return;
    for (const { id } of all.value) await library.loadWebCover(id).catch(() => {});
    refresh();
  }

  const quietListeners = new Set();
  /** While a game runs. */
  function setQuiet(value) {
    quiet = value;
    if (!quiet) inspect();
    quietListeners.forEach((listener) => listener(value));
  }
  const isQuiet = () => quiet;
  const onQuiet = (listener) => quietListeners.add(listener);

  async function add(files) {
    const result = await library.import(files);
    loadCovers();
    return result;
  }

  /** The game `step` places further in the library, starting over at the end. */
  function neighbour(id, step) {
    const list = shown.value.length > 1 ? shown.value : all.value;
    const index = list.findIndex((g) => g.id === id);
    if (list.length < 2) return null;
    return list[(index + step + list.length) % list.length];
  }

  function random(exceptId) {
    const list = all.value.filter((g) => g.id !== exceptId);
    return list[Math.floor(Math.random() * list.length)] || null;
  }

  return {
    all,
    ready,
    error,
    query,
    folder,
    folders,
    sortBy,
    games,
    favorites,
    others,
    shown,
    load,
    rescan,
    setQuiet,
    isQuiet,
    onQuiet,
    add,
    neighbour,
    random,
  };
});
