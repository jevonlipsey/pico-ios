<template>
  <section v-for="group in groups" :key="group.title" :class="compact ? 'mb-4' : 'mb-8'">
    <h2
      v-if="group.title"
      class="text-xs font-bold uppercase tracking-widest mb-3 ml-1"
      :class="group.danger ? 'text-red-500' : 'text-white/40'"
    >
      {{ group.title }}
    </h2>
    <div :class="compact ? 'space-y-2' : 'space-y-3'">
      <template v-for="item in group.items" :key="item.label">
        <label v-if="item.slider" class="block rounded-xl glass" :class="compact ? 'px-3 py-2' : 'p-4'">
          <span class="flex justify-between gap-4">
            <span class="font-medium text-white">{{ item.label }}</span>
            <span class="text-white/40 text-sm">{{ Math.round(item.slider.value * 100) }}%</span>
          </span>
          <span v-if="item.about" class="block text-xs text-white/40 mt-1">{{ item.about }}</span>
          <input
            type="range"
            data-nav
            data-nav-step
            :data-nav-start="item.isStart ? '' : undefined"
            class="w-full accent-purple-500 h-8 mt-1"
            :aria-label="item.label"
            :min="item.slider.min"
            :max="item.slider.max"
            :step="item.slider.step"
            :value="item.slider.value"
            :disabled="disabled"
            @input="item.set(Number($event.target.value))"
            @nav-step="step(item, $event.detail)"
          />
        </label>
        <button
          v-else
          data-nav
          :data-nav-start="item.isStart ? '' : undefined"
          class="w-full flex items-center justify-between gap-4 rounded-xl border text-left transition-colors disabled:opacity-50"
          :class="[
            compact ? 'px-3 py-2' : 'p-4',
            group.danger
              ? 'bg-red-500/10 border-red-500/20 active:bg-red-500/20'
              : 'bg-white/5 border-white/10 active:bg-white/10',
          ]"
          :role="item.isOn === undefined ? undefined : 'switch'"
          :aria-checked="item.isOn"
          :disabled="disabled || item.disabled"
          @click="run(item)"
        >
          <span>
            <span class="block font-medium" :class="group.danger ? 'text-red-400' : 'text-white'">{{ item.label }}</span>
            <span v-if="item.about" class="block text-xs text-white/40" :class="{ 'mt-1': !compact }">{{ item.about }}</span>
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
      </template>
    </div>
  </section>
</template>

<script setup>
import { useToast } from "../../composables/useToast";
import { haptics } from "../../utils/haptics";

defineProps({
  /**
   * { title?, danger?, items: { label, about?, value?, isOn?, disabled?, isStart?, run() }[] }[]
   * A slider item has slider: { value, min, max, step } and set(value), with values from 0 to 1.
   */
  groups: { type: Array, required: true },
  disabled: Boolean,
  compact: Boolean,
});
const { showToast } = useToast();

/** One step with left or right of a gamepad or keyboard. */
function step({ slider, set }, direction) {
  const next = Math.round((slider.value + direction * slider.step) * 100) / 100;
  set(Math.min(slider.max, Math.max(slider.min, next)));
}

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
