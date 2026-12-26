<template>
  <div
    class="fixed inset-0 z-[300] flex justify-center p-4 bg-black/60"
    :class="dialog.kind === 'choose' ? 'items-end sm:items-center' : 'items-center'"
    role="dialog"
    aria-modal="true"
    :aria-label="dialog.title"
    @click.self="cancel"
  >
    <div
      ref="root"
      class="dialog-panel w-full max-w-sm max-h-full overflow-y-auto no-scrollbar rounded-2xl glass-panel p-5 touch-pan-y mb-[env(safe-area-inset-bottom)]"
    >
      <div class="flex items-center gap-3" :class="{ 'mb-4': dialog.kind === 'choose' }">
        <img v-if="dialog.image" :src="dialog.image" alt="" class="h-14 rounded-md pixelated" />
        <div class="min-w-0">
          <h2 class="text-lg font-bold text-white break-words">{{ dialog.title }}</h2>
          <p v-if="dialog.message" class="text-white/50 text-sm mt-1 whitespace-pre-line break-words">
            {{ dialog.message }}
          </p>
        </div>
      </div>

      <div v-if="dialog.kind === 'choose'" class="flex flex-col gap-1.5">
        <button
          v-for="option in dialog.options"
          :key="option.label"
          data-nav
          :data-nav-start="option.isChosen ? 'always' : undefined"
          :aria-current="option.isChosen || undefined"
          class="flex items-center justify-between gap-3 text-left px-4 rounded-xl active:bg-white/20 transition-colors"
          :class="[
            option.danger ? 'text-red-400' : 'text-white',
            option.isChosen ? 'bg-purple-500/30' : 'bg-white/5',
            option.preview ? 'py-2' : 'py-3',
          ]"
          @click="dialog.close(option.value)"
        >
          <span class="font-medium">{{ option.label }}</span>
          <component :is="option.preview" v-if="option.preview" />
          <span v-if="option.hint" class="text-xs text-white/40">{{ option.hint }}</span>
        </button>
        <button data-nav class="dialog-button mt-1.5" @click="cancel">Cancel</button>
      </div>

      <form v-else class="mt-5" @submit.prevent="accept">
        <input
          v-if="dialog.kind === 'prompt'"
          ref="field"
          v-model="text"
          type="text"
          data-nav
          autocomplete="off"
          autocapitalize="off"
          class="w-full bg-black/30 border border-white/10 rounded-xl p-3 mb-5 text-base text-white focus:border-purple-500 focus:outline-none"
        />
        <div class="flex justify-end gap-3">
          <button v-if="dialog.cancel" type="button" data-nav class="dialog-button" @click="cancel">
            {{ dialog.cancel }}
          </button>
          <button
            type="submit"
            data-nav
            data-nav-start
            :class="dialog.danger ? 'dialog-button-danger' : 'dialog-button-primary'"
          >
            {{ dialog.action }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { useNavigation } from "../../composables/useNavigation";

const props = defineProps({ dialog: { type: Object, required: true } });
const root = ref(null);
const field = ref(null);
const text = ref(props.dialog.value || "");

const cancel = () => props.dialog.close(props.dialog.kind === "confirm" ? false : null);
const accept = () => props.dialog.close(props.dialog.kind === "prompt" ? text.value : true);

useNavigation(root, { onBack: cancel });
onMounted(() => {
  field.value?.focus();
  field.value?.select();
});
</script>
