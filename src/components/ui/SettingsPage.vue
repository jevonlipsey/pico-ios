<template>
  <!-- one page of the settings, on their own screen or over a paused game -->
  <div ref="root">
    <ScreenHeader :title="current.title" :compact="!!game" :on-back="() => $emit('back')" />
    <KeyboardSettings v-if="page === 'input'" />
    <SavedGames v-else-if="page === 'saves'" :game="game" @load="load" />
    <SettingsList
      v-else
      :key="page"
      :groups="current.groups"
      :depth="page === 'main' ? 0 : 1"
      :disabled="busy"
      :compact="!!game"
    />
    <p v-if="page === 'main' && !game" class="text-center text-[10px] font-mono uppercase tracking-widest text-white/30">
      Pocket8 v{{ version }}
    </p>
  </div>
</template>

<script>
// the row that was last opened on each page, so that coming back starts there
const lastOpened = {};
</script>

<script setup>
import { computed, h, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { useDialogs } from "../../composables/useDialogs";
import { useGameActions } from "../../composables/useGameActions";
import { useNavigation } from "../../composables/useNavigation";
import { useToast } from "../../composables/useToast";
import { library } from "../../library/library";
import { nearby } from "../../nearby/transport";
import { backup } from "../../services/backup";
import { isIos } from "../../services/native";
import { openReviewPage } from "../../services/review";
import { share } from "../../services/share";
import { maySupport, openSupportPage } from "../../services/support";
import { useLibraryStore } from "../../stores/library";
import { MIN_OPACITY, SHADERS, useSettingsStore } from "../../stores/settings";
import { useSyncStore } from "../../stores/sync";
import ButtonPreview from "../player/ButtonPreview.vue";
import { SKIN_NAMES } from "../player/buttonSkins";
import KeyboardSettings from "./KeyboardSettings.vue";
import SavedGames from "./SavedGames.vue";
import ScreenHeader from "./ScreenHeader.vue";
import SettingsList from "./SettingsList.vue";

const props = defineProps({
  page: { type: String, default: "main" },
  // the cart that is paused underneath, empty on the settings screen. what
  // would leave it, or delete things, is left out then
  game: { type: String, default: "" },
  // what a tap clicks in a game that reads the mouse, 1 left or 2 right, else 0
  tapButton: { type: Number, default: 0 },
  // "tap" or "trackpad" in such a game, else empty
  mouseControl: { type: String, default: "" },
  // if our cursor is shown over it
  isCursorShown: Boolean,
});
const emit = defineEmits(["open", "back", "load", "move-controls", "move-picture", "tap-button", "mouse-control"]);

const version = __APP_VERSION__;
const router = useRouter();
const settings = useSettingsStore();
const store = useLibraryStore();
const sync = useSyncStore();
const { alert, choose, confirm } = useDialogs();
const { showToast } = useToast();
const { play, playTestCart } = useGameActions();

const root = ref(null);
const busy = ref(false);
const canSupport = ref(false);
onMounted(async () => (canSupport.value = await maySupport()));
useNavigation(root, { onBack: () => emit("back") });

// some settings can be different in each game, see forGame
const own = computed(() => settings.forGame(props.game));
const holderOf = (key) => (key in own.value ? own.value : settings);

const toggle = (key, label, about) => ({
  label,
  about,
  isOn: holderOf(key)[key],
  run: () => (holderOf(key)[key] = !holderOf(key)[key]),
});
const slider = (key, label, min, about, max = 1) => ({
  label,
  about,
  slider: { value: holderOf(key)[key], min, max, step: 0.1 },
  set: (value) => (holderOf(key)[key] = value),
});

/** In a game, the switch and what it covers go first, apart from the rest. */
const groupsOf = (page, perGame, others) =>
  own.value.canOwn
    ? [
        {
          items: [
            {
              label: "Only for this game",
              about: "Use separate settings for this game",
              isOn: own.value.isOwn(page),
              run: () => toggleOwn(page),
            },
            ...perGame,
          ],
        },
        { title: "For all games", items: others },
      ]
    : [{ items: [...perGame, ...others] }];

async function toggleOwn(page) {
  const game = own.value;
  const on = !game.isOwn(page);
  if (!on && game.differs(page)) {
    const yes = await confirm({
      title: "Use the settings of all games?",
      message: "What you changed here for this game is lost.",
      action: "Use them",
    });
    if (!yes) return;
  }
  game.setOwn(page, on);
}
const openPage = (page, label, about) => ({
  label,
  about,
  isStart: lastOpened[props.page] === page,
  run: () => {
    lastOpened[props.page] = page;
    emit("open", page);
  },
});

const PLAYERS = [0, 1, 2, 3, 4, 5, 6, 7];
const nextPlayer = (player) => (player + 1) % PLAYERS.length;

function togglePlayer(player) {
  const others = settings.touchPlayers.filter((p) => p !== player);
  const isOn = others.length < settings.touchPlayers.length;
  // the last one stays, hiding all of them is a setting of its own
  if (!isOn) settings.touchPlayers = [...others, player].sort();
  else if (others.length) settings.touchPlayers = others;
}

const PAGES = {
  main: () => ({
    title: "Settings",
    groups: [
      {
        items: [
          openPage("controls", "Controls", "Joystick, buttons, keyboard"),
          openPage("screen", "Picture and sound", "Screen FX, volume"),
          openPage("players", "Players", "Gamepads, keyboard, touch controls"),
          openPage("games", "Games and saves", "Autosave, saved games"),
          openPage("sync", "Sync and backup", props.game ? "Backup file" : sync.problem || "iCloud Drive sync, backup file"),
          ...(isIos && !props.game ? [openPage("about", "About", "Review, support")] : []),
        ],
      },
    ],
  }),
  controls: () => ({
    title: "Controls",
    groups: groupsOf(
      "controls",
      [
        toggle("useJoystick", "Virtual joystick", "Replaces the D-pad"),
        toggle("swapButtons", "Swap O and X", "Applies to on-screen buttons and gamepads"),
        slider("buttonOpacity", "Button opacity", MIN_OPACITY),
        {
          label: "Button style",
          about: "Appearance of the on-screen buttons",
          value: SKIN_NAMES[own.value.buttonSkin],
          run: chooseSkin,
        },
        {
          label: "Move controls",
          about: settings.hideControls ? "The on-screen controls are hidden" : "Change position and size, separately for portrait and landscape",
          disabled: settings.hideControls,
          run: () =>
            props.game
              ? emit("move-controls")
              : alert({
                  title: "Move controls",
                  message: "They are moved on top of a game. While one runs, open the pause menu, then Settings and Controls.",
                }),
        },
        ...(props.mouseControl
          ? [
              {
                label: "Mouse control",
                about: "Saved for this game",
                value: props.mouseControl === "trackpad" ? "Trackpad" : "Tap",
                run: () => emit("mouse-control", props.mouseControl === "trackpad" ? "tap" : "trackpad"),
              },
            ]
          : []),
        ...(props.mouseControl === "trackpad"
          ? [
              {
                label: "Show cursor",
                about: "A pointer over the game, saved for this game",
                isOn: props.isCursorShown,
                run: () => (settings.mouseCursor = { ...settings.mouseCursor, [props.game]: !props.isCursorShown }),
              },
            ]
          : []),
        ...(props.tapButton && props.mouseControl !== "trackpad"
          ? [
              {
                label: "Tap on the picture",
                about: "Saved for this game",
                value: props.tapButton === 2 ? "Right click" : "Left click",
                run: () => emit("tap-button", 3 - props.tapButton),
              },
            ]
          : []),
      ],
      [
        ...(props.mouseControl === "trackpad" ? [slider("trackpadSpeed", "Trackpad speed", 0.5, "", 2)] : []),
        toggle("haptics", "Haptic feedback", "Vibrate when on-screen buttons are pressed"),
        toggle("hideControls", "Hide on-screen controls", "For use with a gamepad or keyboard"),
        openPage("input", "Keyboard", "Change key assignments"),
      ],
    ),
  }),
  screen: () => ({
    title: "Picture and sound",
    groups: groupsOf(
      "screen",
      [
        {
          label: "Screen FX",
          about: "Simulates a CRT display",
          value: { off: "Off", soft: "Soft", crt: "CRT" }[own.value.shader],
          run: () => (own.value.shader = SHADERS[(SHADERS.indexOf(own.value.shader) + 1) % SHADERS.length]),
        },
        {
          label: "Size and position",
          about: "Move, resize or stretch the picture",
          run: () =>
            props.game
              ? emit("move-picture")
              : alert({
                  title: "Size and position",
                  message: "The picture is moved while a game runs. Open the pause menu, then Settings and Picture and sound.",
                }),
        },
      ],
      [
        slider("volume", "Game volume", 0, settings.muted ? "Games are muted" : ""),
        toggle("muted", "Mute games", "Turn off all game sound"),
        toggle("mixAudio", "Mix with other audio", "Allow audio from other apps while playing"),
      ],
    ),
  }),
  players: () => ({
    title: "Players",
    groups: [
      ...(nearby && !props.game
        ? [
            {
              title: "Nearby play",
              items: [{ label: "Join a nearby game", about: "Connect to a game running on another device", run: () => router.push("/join") }],
            },
          ]
        : []),
      {
        title: "Gamepads and keyboard",
        items: [
          {
            label: "First gamepad",
            about: "Additional gamepads use the next player numbers",
            value: `Player ${settings.gamepadPlayer + 1}`,
            run: () => (settings.gamepadPlayer = nextPlayer(settings.gamepadPlayer)),
          },
          {
            label: "Keyboard",
            about: "Player controlled by the keyboard",
            value: `Player ${settings.keyboardPlayer + 1}`,
            run: () => (settings.keyboardPlayer = nextPlayer(settings.keyboardPlayer)),
          },
        ],
      },
      {
        title: "On-screen controls",
        items: PLAYERS.map((player) => ({
          label: `Player ${player + 1}`,
          isOn: settings.touchPlayers.includes(player),
          run: () => togglePlayer(player),
        })),
      },
    ],
  }),
  games: () => ({
    title: "Games and saves",
    groups: [
      {
        items: [
          toggle("autoResume", "Continue where I left off", "Load the autosave when a game starts"),
          toggle("rewind", "Rewind", "Go back up to 30 seconds. Hold Rewind, L2 or Backspace, or use the pause menu."),
          openPage("saves", "Saved games", "Load, share or delete save states"),
          ...(props.game
            ? []
            : [
                openPage("playtime", "Play time", "Time played per game, stored on this device"),
                { label: "Rescan library", about: "Find carts added through the Files app", run: rescan },
                { label: "Test cart", about: "Test buttons, sound and touch input", run: playTestCart },
              ]),
        ],
      },
      ...(props.game
        ? []
        : [
            {
              title: "Danger zone",
              danger: true,
              items: [{ label: "Delete all games", about: "Deletes every cart. Saves are kept.", run: reset }],
            },
          ]),
    ],
  }),
  sync: () => ({
    title: "Sync and backup",
    groups: [
      {
        items: [
          ...(isIos && !props.game
            ? [
                {
                  label: "Sync with other devices",
                  about:
                    sync.problem ||
                    (sync.folder ? `Folder: ${sync.folder}` : "Sync carts and saves through iCloud Drive"),
                  value: sync.status,
                  run: openSync,
                },
              ]
            : []),
          { label: "Back up everything", about: "Export all carts and saves to one file", run: makeBackup },
        ],
      },
    ],
  }),
  about: () => ({
    title: "About",
    groups: [
      {
        items: isIos
          ? [
              { label: "Review Pocket8", about: "Rate it on the App Store", run: openReviewPage },
              ...(canSupport.value
                ? [{ label: "Support on Ko-fi", about: "Donate to the developer", run: openSupportPage }]
                : []),
            ]
          : [],
      },
    ],
  }),
  input: () => ({ title: "Keyboard" }),
  saves: () => ({ title: "Saved games" }),
};
const current = computed(() => (PAGES[props.page] || PAGES.main)());

function load(id, save) {
  if (props.game) emit("load", save);
  else if (id) play(id, { state: save.file });
  else showToast("Add this game to your library first");
}

async function chooseSkin() {
  const skin = await choose({
    title: "Button style",
    options: Object.entries(SKIN_NAMES).map(([value, label]) => ({
      label,
      value,
      preview: () => h(ButtonPreview, { skin: value }),
      isChosen: value === own.value.buttonSkin,
    })),
  });
  if (skin) own.value.buttonSkin = skin;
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
  settings.forgetGames();
  showToast("All games deleted");
  router.push("/");
}
</script>
