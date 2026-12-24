<template>
  <section v-for="group in groups" :key="group.title" class="mb-8">
    <h2 class="text-xs font-bold uppercase tracking-widest mb-3 ml-1" :class="group.danger ? 'text-red-500' : 'text-white/40'">
      {{ group.title }}
    </h2>
    <div class="space-y-3">
      <button
        v-for="item in group.items"
        :key="item.label"
        data-nav
        class="w-full flex items-center justify-between gap-4 p-4 rounded-xl border text-left transition-colors"
        :class="
          group.danger
            ? 'bg-red-500/10 border-red-500/20 active:bg-red-500/20'
            : 'bg-white/5 border-white/10 active:bg-white/10'
        "
        :role="item.isOn === undefined ? undefined : 'switch'"
        :aria-checked="item.isOn"
        :disabled="disabled"
        @click="run(item)"
      >
        <span>
          <span class="block font-medium" :class="group.danger ? 'text-red-400' : 'text-white'">{{ item.label }}</span>
          <span class="block text-xs text-white/40 mt-1">{{ item.about }}</span>
        </span>
        <span
          v-if="item.isOn !== undefined"
          class="w-12 h-7 shrink-0 rounded-full transition-colors relative"
          :class="item.isOn ? 'bg-purple-500' : 'bg-white/10'"
        >
          <span
            class="absolute top-1 left-1 w-5 h-5 bg-white rounded-full transition-transform shadow-sm"
            :class="{ 'translate-x-5': item.isOn }"
          ></span>
        </span>
        <span v-else-if="item.value" class="shrink-0 text-white/40 text-sm">{{ item.value }}</span>
        <svg v-else class="shrink-0 w-4 h-4 text-white/30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </div>
  </section>
</template>

<script setup>
import { useToast } from "../../composables/useToast";
import { haptics } from "../../utils/haptics";

defineProps({
  /** { title, danger?, items: { label, about?, value?, isOn?, run() }[] }[] */
  groups: { type: Array, required: true },
  disabled: Boolean,
});
const { showToast } = useToast();

async function run(item) {
  haptics.impact();
  try {
    await item.run();
  } catch (e) {
    console.error("[settings]", item.label, e);
    showToast("That did not work");
  }
}
</script>
