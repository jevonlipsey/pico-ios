<template>
  <TransitionGroup tag="div" name="row" class="stagger relative flex flex-col gap-2" @before-leave="holdPlace">
    <div
      v-for="save in saves"
      :key="save.file"
      :ref="(el) => watchRow(el, save.file)"
      class="flex items-stretch rounded-xl glass overflow-hidden"
    >
      <button
        data-nav
        class="press press-wide flex-1 min-w-0 flex items-center gap-3 p-3 text-left rounded-xl active:bg-white/10"
        :data-save="save.file"
        @click="$emit('load', save)"
      >
        <div class="w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-indigo-500/20 border border-white/10">
          <img v-if="pictures[save.file]" :src="pictures[save.file]" alt="" class="appear w-full h-full pixelated" />
        </div>
        <span class="min-w-0">
          <span class="block text-pico-sm font-pico text-white truncate">{{ nameOf(save) }}</span>
          <span class="block text-xs text-white/40 mt-1">{{ formatDate(save.mtime) }}</span>
        </span>
      </button>
      <button
        data-nav
        aria-label="More"
        class="press press-small w-12 shrink-0 text-white/40 rounded-xl active:bg-white/10"
        @click="openMenu(save)"
      >
        <svg class="w-5 h-5 mx-auto" viewBox="0 0 20 20" fill="currentColor">
          <circle v-for="x in [4, 10, 16]" :key="x" :cx="x" cy="10" r="1.6" />
        </svg>
      </button>
    </div>
  </TransitionGroup>
</template>

<script setup>
import { onUnmounted, reactive } from "vue";
import { states } from "../saves/states";
import { share } from "../services/share";
import { storage, SAVES } from "../services/storage";
import { useDialogs } from "../composables/useDialogs";
import { useToast } from "../composables/useToast";
import { holdPlace } from "./ui/lists";

defineProps({ saves: { type: Array, required: true } });
const emit = defineEmits(["load", "changed"]);
const { choose, confirm } = useDialogs();
const { showToast } = useToast();

const nameOf = (save) => (save.isAuto ? "Autosave" : `Slot ${save.slot || 1}`);
const formatDate = (time) =>
  time ? new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";

// each picture is inside a file of about a megabyte, so only what is on screen
// is read, one after another
const pictures = reactive({});
const rows = new Map();
let loading = Promise.resolve();
const observer = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      const { file } = target.dataset;
      if (!isIntersecting || file in pictures) continue;
      loading = loading.then(async () => {
        if (rows.get(file) !== target || file in pictures) return;
        pictures[file] = await states.screenshot(file).catch(() => null);
      });
    }
  },
  { rootMargin: "200px" },
);
function watchRow(el, file) {
  if (rows.get(file) === el) return;
  if (rows.has(file)) observer.unobserve(rows.get(file));
  rows.delete(file);
  if (!el) return;
  el.dataset.file = file;
  rows.set(file, el);
  observer.observe(el);
}
onUnmounted(() => {
  observer.disconnect();
  rows.clear();
});

async function openMenu(save) {
  const action = await choose({
    title: nameOf(save),
    message: formatDate(save.mtime),
    image: pictures[save.file],
    options: [
      { label: "Load", value: "load" },
      { label: "Share file", value: "share" },
      { label: "Delete", value: "delete", danger: true },
    ],
  });
  if (action === "load") emit("load", save);
  if (action === "share") {
    await share
      .bytes(save.file, await storage.readBytes(`${SAVES}/${save.file}`))
      .catch(() => showToast("This save could not be shared"));
  }
  if (action === "delete" && (await confirm({ title: "Delete this save?", action: "Delete", danger: true }))) {
    await states.remove(save.file).catch(() => showToast("This save could not be deleted"));
    emit("changed");
  }
}
</script>
