<template>
  <main ref="root" class="fixed inset-0 bg-screen overflow-y-auto overscroll-contain no-scrollbar touch-pan-y">
    <div class="max-w-2xl mx-auto px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+3rem)]">
      <ScreenHeader title="Settings" />
      <SettingsList :groups="groups" :disabled="busy" />
      <p class="text-center text-[10px] font-mono uppercase tracking-widest text-white/30">Pocket8 v{{ version }}</p>
    </div>
  </main>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import ScreenHeader from "../components/ui/ScreenHeader.vue";
import SettingsList from "../components/ui/SettingsList.vue";
import { useDialogs } from "../composables/useDialogs";
import { useGameActions } from "../composables/useGameActions";
import { useGoBack } from "../composables/useGoBack";
import { useNavigation } from "../composables/useNavigation";
import { useToast } from "../composables/useToast";
import { library } from "../library/library";
import { nearby } from "../nearby/transport";
import { backup } from "../services/backup";
import { isIos } from "../services/native";
import { openReviewPage } from "../services/review";
import { share } from "../services/share";
import { maySupport, openSupportPage } from "../services/support";
import { useLibraryStore } from "../stores/library";
import { SHADERS, useSettingsStore } from "../stores/settings";
import { useSyncStore } from "../stores/sync";

const version = __APP_VERSION__;
const router = useRouter();
const settings = useSettingsStore();
const store = useLibraryStore();
const { alert, choose, confirm } = useDialogs();
const { showToast } = useToast();
const { playTestCart } = useGameActions();

const sync = useSyncStore();
const syncAbout = computed(
  () => sync.problem || (sync.folder ? `Uses the folder ${sync.folder}` : "Share carts and saves through iCloud Drive"),
);

const root = ref(null);
const busy = ref(false);
const canSupport = ref(false);
onMounted(async () => (canSupport.value = await maySupport()));
useNavigation(root, { onBack: useGoBack() });

const toggle = (key, label, about) => ({
  label,
  about,
  isOn: settings[key],
  run: () => (settings[key] = !settings[key]),
});

const groups = computed(() => [
  {
    title: "Controls",
    items: [
      toggle("useJoystick", "Virtual joystick", "A stick instead of a D-pad"),
      toggle("swapButtons", "Swap O and X", "On screen and on gamepads"),
      toggle("haptics", "Haptic feedback", "Feel the on-screen buttons"),
      toggle("hideControls", "Hide on-screen controls", "For playing with a gamepad or keyboard"),
      { label: "Keyboard", about: "Choose the keys", run: () => router.push("/settings/input") },
    ],
  },
  {
    title: "Playing together",
    items: [
      { label: "Players", about: "Who uses which gamepad, keyboard or touch controls", run: () => router.push("/settings/players") },
      ...(nearby
        ? [{ label: "Join a nearby game", about: "Play along on this device", run: () => router.push("/join") }]
        : []),
    ],
  },
  {
    title: "Picture and sound",
    items: [
      { label: "Screen FX", about: "Look like an old screen", value: { off: "Off", soft: "Soft", crt: "CRT" }[settings.shader], run: nextShader },
      toggle("muted", "Mute games", "No sound at all"),
      toggle("mixAudio", "Mix with other audio", "Keep your music or podcast playing"),
    ],
  },
  {
    title: "Games",
    items: [
      toggle("autoResume", "Continue where I left off", "Load the autosave when a game starts"),
      { label: "Saved games", about: "Load, share or delete save states", run: () => router.push("/settings/saves") },
      { label: "Rescan library", about: "Look for carts added in the Files app", run: rescan },
      ...(isIos
        ? [{ label: "Sync with other devices", about: syncAbout.value, value: sync.status, run: openSync }]
        : []),
      { label: "Back up everything", about: "Carts and saves in one file, for iCloud Drive or another device", run: makeBackup },
      { label: "Test cart", about: "Check buttons, sound and touch on this device", run: playTestCart },
    ],
  },
  ...(isIos
    ? [
        {
          title: "Pocket8",
          items: [
            { label: "Review Pocket8", about: "Rate it on the App Store", run: openReviewPage },
            ...(canSupport.value
              ? [{ label: "Support on Ko-fi", about: "Buy the developer a coffee, if you like", run: openSupportPage }]
              : []),
          ],
        },
      ]
    : []),
  {
    title: "Danger zone",
    danger: true,
    items: [{ label: "Delete all games", about: "Deletes every cart. Saves are kept.", run: reset }],
  },
]);

function nextShader() {
  settings.shader = SHADERS[(SHADERS.indexOf(settings.shader) + 1) % SHADERS.length];
}

async function rescan() {
  const count = await store.rescan();
  showToast(count === null ? "Your library could not be read" : `Found ${count} carts`);
}

async function openSync() {
  if (!sync.folder) {
    const yes = await confirm({
      title: "Sync with other devices",
      message:
        "Make an empty folder in iCloud Drive and choose it here, on every device. " +
        "Carts and saves are then kept the same everywhere, and deleting a game deletes it on all of them.",
      action: "Choose folder",
    });
    if (!yes || !(await sync.choose())) return;
  } else {
    const action = await choose({
      title: `Syncing with ${sync.folder}`,
      message: sync.problem,
      options: [
        { label: "Sync now", value: "run" },
        { label: "Choose another folder", value: "choose" },
        { label: "Stop syncing", value: "stop", hint: "keeps all files" },
      ],
    });
    if (action === "stop") return sync.stop();
    if (!action || (action === "choose" && !(await sync.choose()))) return;
  }
  const result = await sync.run();
  if (!result) return alert({ title: "Syncing did not work", message: sync.problem });
  const { received, sent } = result;
  showToast(sync.problem || (received.length + sent.length ? `${received.length} received, ${sent.length} sent` : "Everything is up to date"));
}

async function makeBackup() {
  busy.value = true;
  showToast("Packing...", { duration: 60000 });
  try {
    await share.stream(`Pocket8 ${new Date().toISOString().slice(0, 10)}.zip`, async (write) => {
      await backup.create(write);
      showToast("Backup ready");
    });
  } catch (e) {
    console.error("[backup] failed", e);
    showToast("The backup could not be made");
  } finally {
    busy.value = false;
  }
}

async function reset() {
  const count = library.files.size;
  const yes = await confirm({
    title: "Delete all games?",
    message: `This deletes ${count} carts, with their names and play counts${sync.folder ? ", also on the devices you sync with" : ""}. This cannot be undone.`,
    action: "Delete all",
    danger: true,
  });
  if (!yes) return;
  await library.reset();
  showToast("All games deleted");
  router.push("/");
}
</script>
