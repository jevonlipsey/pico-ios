<template>
  <main ref="root" class="fixed inset-0 bg-oled-dark overflow-y-auto overscroll-contain no-scrollbar touch-pan-y">
    <div class="max-w-2xl mx-auto px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+3rem)]">
      <ScreenHeader title="Saves" />
      <p v-if="loaded && !groups.length" class="text-center text-white/40 py-20">No saves yet</p>
      <section v-for="group in groups" :key="group.key" class="mb-8">
        <h2 class="text-xs font-bold text-white/40 uppercase tracking-widest mb-3 ml-1">{{ group.name }}</h2>
        <SaveList :saves="group.saves" @load="play(group, $event)" @changed="load" />
      </section>
    </div>
  </main>
</template>

<script setup>
import { onMounted, ref } from "vue";
import SaveList from "../components/SaveList.vue";
import ScreenHeader from "../components/ui/ScreenHeader.vue";
import { useGameActions } from "../composables/useGameActions";
import { useGoBack } from "../composables/useGoBack";
import { useNavigation } from "../composables/useNavigation";
import { useToast } from "../composables/useToast";
import { library } from "../library/library";
import { nameFromFile } from "../library/names";
import { saveKey, states } from "../saves/states";

const root = ref(null);
const groups = ref([]);
const loaded = ref(false);
const actions = useGameActions();
const { showToast } = useToast();
useNavigation(root, { onBack: useGoBack() });

async function load() {
  await library.init();
  const byKey = new Map([...library.files.keys()].map((id) => [saveKey(id).toLowerCase(), id]));
  const found = new Map();
  for (const save of await states.all()) {
    if (!found.has(save.key)) {
      const id = byKey.get(save.key);
      found.set(save.key, {
        key: save.key,
        id,
        name: id ? library.find(id).name : `${nameFromFile(save.key)} (not in library)`,
        saves: [],
      });
    }
    found.get(save.key).saves.push(save);
  }
  groups.value = [...found.values()];
  loaded.value = true;
}
onMounted(load);

function play({ id }, save) {
  if (id) actions.play(id, { state: save.file });
  else showToast("Add this game to your library first");
}
</script>
