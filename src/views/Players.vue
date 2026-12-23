<template>
  <main ref="root" class="fixed inset-0 bg-oled-dark overflow-y-auto overscroll-contain no-scrollbar touch-pan-y">
    <div class="max-w-2xl mx-auto px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+3rem)]">
      <ScreenHeader title="Players" />
      <SettingsList :groups="groups" />
    </div>
  </main>
</template>

<script setup>
import { computed, ref } from "vue";
import ScreenHeader from "../components/ui/ScreenHeader.vue";
import SettingsList from "../components/ui/SettingsList.vue";
import { useGoBack } from "../composables/useGoBack";
import { useNavigation } from "../composables/useNavigation";
import { useSettingsStore } from "../stores/settings";

const settings = useSettingsStore();
const root = ref(null);
useNavigation(root, { onBack: useGoBack() });

const PLAYERS = [0, 1, 2, 3, 4, 5, 6, 7];
const next = (player) => (player + 1) % PLAYERS.length;

function toggle(player) {
  const others = settings.touchPlayers.filter((p) => p !== player);
  const isOn = others.length < settings.touchPlayers.length;
  // the last one stays, hiding all of them is a setting of its own
  if (!isOn) settings.touchPlayers = [...others, player].sort();
  else if (others.length) settings.touchPlayers = others;
}

const groups = computed(() => [
  {
    title: "Gamepads and keyboard",
    items: [
      {
        label: "First gamepad",
        about: "More gamepads are the players after it",
        value: `Player ${settings.gamepadPlayer + 1}`,
        run: () => (settings.gamepadPlayer = next(settings.gamepadPlayer)),
      },
      {
        label: "Keyboard",
        about: "Also for menus, whoever it is",
        value: `Player ${settings.keyboardPlayer + 1}`,
        run: () => (settings.keyboardPlayer = next(settings.keyboardPlayer)),
      },
    ],
  },
  {
    title: "On-screen controls",
    items: PLAYERS.map((player) => ({
      label: `Player ${player + 1}`,
      isOn: settings.touchPlayers.includes(player),
      run: () => toggle(player),
    })),
  },
]);
</script>
