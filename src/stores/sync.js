import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { App } from "@capacitor/app";
import { library } from "../library/library";
import { isIos } from "../services/native";
import { storage } from "../services/storage";
import { sharedFolder } from "../sync/folder";
import { Sync } from "../sync/Sync";
import { useLibraryStore } from "./library";

const RECORD = "pico_sync_record";
const DEVICE = "pico_sync_device";
const CALM = 4000;

const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");

function deviceId() {
  let id = localStorage.getItem(DEVICE);
  if (!id) localStorage.setItem(DEVICE, (id = newId()));
  return id;
}

const record = {
  load() {
    try {
      return JSON.parse(localStorage.getItem(RECORD)) || {};
    } catch {
      return {};
    }
  },
  save: (data) => localStorage.setItem(RECORD, JSON.stringify(data)),
};

/** Sharing carts and saves with other devices, through a folder. */
export const useSyncStore = defineStore("sync", () => {
  const games = useLibraryStore();
  const folder = ref(null);
  const isRunning = ref(false);
  const problem = ref("");
  const status = computed(() => {
    if (!folder.value) return "Off";
    if (isRunning.value) return "Syncing";
    return problem.value ? "Problem" : "On";
  });
  let current = null;
  let again = false;
  let timer = null;

  async function syncOnce() {
    const sync = new Sync({
      local: { ...storage, list: storage.listStrict },
      remote: sharedFolder,
      record,
      device: deviceId(),
      library: { read: () => library.metadata, merge: (data) => library.mergeMetadata(data) },
      // what a running game saves must not be replaced under it
      shouldStop: () => games.isQuiet(),
    });
    const result = await sync.run();
    if ([...result.received, ...result.removed].some((path) => path.startsWith("Carts/"))) await games.rescan();
    return result;
  }

  /** Syncs now. Resolves to null if that is not possible, see `problem`. */
  function run() {
    if (!folder.value || games.isQuiet()) return Promise.resolve(null);
    if (current) {
      again = true;
      return current;
    }
    isRunning.value = true;
    current = library
      .init()
      .then(syncOnce)
      .then((result) => {
        problem.value = result.failed.length ? "Some files could not be synced." : "";
        return result;
      })
      .catch((e) => {
        console.error("[sync]", e);
        problem.value = e.message || "The folder cannot be reached right now.";
        return null;
      })
      .finally(() => {
        current = null;
        isRunning.value = false;
        if (again) soon();
        again = false;
      });
    return current;
  }

  /** Syncs once nothing changed for a moment. */
  function soon() {
    if (!folder.value) return;
    clearTimeout(timer);
    timer = setTimeout(run, CALM);
  }

  async function start() {
    if (!isIos) return;
    library.onChange(() => !isRunning.value && soon());
    games.onQuiet((isQuiet) => !isQuiet && soon());
    App.addListener("appStateChange", ({ isActive }) => isActive && soon());
    folder.value = await sharedFolder.name().catch(() => null);
    run();
  }

  /** Asks for a folder. Resolves to its name, or null. */
  async function choose() {
    const name = await sharedFolder.pick();
    if (!name) return null;
    // another folder: nothing is known about it
    localStorage.removeItem(RECORD);
    folder.value = name;
    problem.value = "";
    return name;
  }

  async function stop() {
    clearTimeout(timer);
    await sharedFolder.forget();
    localStorage.removeItem(RECORD);
    folder.value = null;
    problem.value = "";
  }

  return { folder, status, problem, isRunning, start, run, choose, stop };
});
