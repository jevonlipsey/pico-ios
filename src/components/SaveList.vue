<template>
  <div class="flex flex-col gap-2">
    <div
      v-for="save in saves"
      :key="save.file"
      class="flex items-stretch rounded-xl bg-white/5 border border-white/5 overflow-hidden"
    >
      <button
        data-nav
        class="flex-1 min-w-0 flex items-center gap-3 p-3 text-left rounded-xl active:bg-white/10 transition-colors"
        :data-save="save.file"
        @click="$emit('load', save)"
      >
        <div class="w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-indigo-500/20 border border-white/10">
          <img v-if="pictures[save.file]" :src="pictures[save.file]" alt="" class="w-full h-full pixelated" />
        </div>
        <span class="min-w-0">
          <span class="block text-sm font-pico text-white truncate">{{ nameOf(save) }}</span>
          <span class="block text-xs text-white/40 mt-1">{{ formatDate(save.mtime) }}</span>
        </span>
      </button>
      <button
        data-nav
        aria-label="More"
        class="w-12 shrink-0 text-white/40 rounded-xl active:bg-white/10"
        @click="openMenu(save)"
      >
        •••
      </button>
    </div>
  </div>
</template>

<script setup>
import { onUnmounted, reactive, watch } from "vue";
import { states } from "../saves/states";
import { share } from "../services/share";
import { storage, SAVES } from "../services/storage";
import { useDialogs } from "../composables/useDialogs";
import { useToast } from "../composables/useToast";

const props = defineProps({ saves: { type: Array, required: true } });
const emit = defineEmits(["load", "changed"]);
const { choose, confirm } = useDialogs();
const { showToast } = useToast();

const nameOf = (save) => (save.isAuto ? "Autosave" : `Slot ${save.slot || 1}`);
const formatDate = (time) =>
  time ? new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";

// one after another: each picture is inside a file of about a megabyte
const pictures = reactive({});
let stopped = false;
let loading = Promise.resolve();
watch(
  () => props.saves,
  (saves) => {
    loading = loading.then(async () => {
      for (const { file } of saves.slice(0, 30)) {
        if (stopped) return;
        if (file in pictures) continue;
        pictures[file] = await states.screenshot(file).catch(() => null);
      }
    });
  },
  { immediate: true },
);
onUnmounted(() => (stopped = true));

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
