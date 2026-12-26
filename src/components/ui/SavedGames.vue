<template>
  <div :class="{ arrive: arriving }">
    <p v-if="loaded && !groups.length" class="appear text-center text-white/40" :class="game ? 'py-6' : 'py-20'">No saves yet</p>
    <TransitionGroup tag="div" name="row" class="stagger relative" @before-leave="holdPlace">
      <section v-for="group in groups" :key="group.key" class="mb-8">
        <h2 class="text-xs font-bold text-white/40 uppercase tracking-widest mb-3 ml-1">{{ group.name }}</h2>
        <SaveList :saves="group.saves" @load="$emit('load', group.id, $event)" @changed="load" />
      </section>
    </TransitionGroup>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { library } from "../../library/library";
import { nameFromFile } from "../../library/names";
import { saveKey, states } from "../../saves/states";
import SaveList from "../SaveList.vue";
import { holdPlace, useArrival } from "./lists";

const props = defineProps({
  // only the saves of this cart, while it is played
  game: { type: String, default: "" },
});
defineEmits(["load"]);

const groups = ref([]);
const loaded = ref(false);
const arriving = useArrival(2);

async function load() {
  await library.init();
  const byKey = new Map([...library.files.keys()].map((id) => [saveKey(id).toLowerCase(), id]));
  const found = new Map();
  for (const save of props.game ? await states.of(props.game) : await states.all()) {
    if (!found.has(save.key)) {
      const id = props.game || byKey.get(save.key);
      found.set(save.key, {
        key: save.key,
        id,
        name: id ? library.find(id)?.name : `${nameFromFile(save.key)} (not in library)`,
        saves: [],
      });
    }
    found.get(save.key).saves.push(save);
  }
  groups.value = [...found.values()];
  loaded.value = true;
}
onMounted(load);
</script>
