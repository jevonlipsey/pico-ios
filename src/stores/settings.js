import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { TEST_CART } from "../cart/testCart";
import { SKIN_NAMES } from "../components/player/buttonSkins";
import { DEFAULT_KEYMAP, PicoButton } from "../input/buttons";

/** A ref that is kept in localStorage. */
function stored(key, initial, { read = JSON.parse, write = JSON.stringify } = {}) {
  let value = initial;
  try {
    const text = localStorage.getItem(key);
    if (text !== null) value = read(text) ?? initial;
  } catch {
    // damaged, start over
  }
  const state = ref(value);
  watch(state, (now) => localStorage.setItem(key, write(now)), { deep: true, flush: "sync" });
  return state;
}

const oneOf = (options) => ({
  read: (text) => (options.includes(text) ? text : null),
  write: String,
});

const readKeymap = (text) => {
  const map = JSON.parse(text);
  // older versions stored an empty one by accident
  return map && Object.values(map).some(Number) ? map : null;
};

const isPlayer = (value) => Number.isInteger(value) && value >= 0 && value < 8;
const readPlayer = (text) => (isPlayer(JSON.parse(text)) ? JSON.parse(text) : null);
const readPlayers = (text) => {
  const players = [JSON.parse(text)].flat().filter(isPlayer);
  return players.length ? [...new Set(players)].sort() : null;
};

/** { [cartId]: value }, without what is not such a value. */
const byCart = (isValue) => ({
  read: (text) => Object.fromEntries(Object.entries(JSON.parse(text) || {}).filter(([, value]) => isValue(value))),
});

/** A number between these two. */
const between = (min, max) => ({
  read: (text) => {
    const value = JSON.parse(text);
    return typeof value === "number" ? Math.min(max, Math.max(min, value)) : null;
  },
});

export const SHADERS = ["off", "soft", "crt"];
export const BUTTON_SKINS = Object.keys(SKIN_NAMES);
/** The lowest that the touch controls can still be found at. */
export const MIN_OPACITY = 0.5;

const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const isFlag = (value) => (typeof value === "boolean" ? value : null);

/*
 * What a game can have of its own, by the settings page it is on, each with
 * how its value is checked when read, like the one for all games. A new one
 * only needs a line here.
 */
const GAME_SETTINGS = {
  controls: {
    useJoystick: isFlag,
    swapButtons: isFlag,
    buttonOpacity: (value) => between(MIN_OPACITY, 1).read(JSON.stringify(value)),
    buttonSkin: (value) => oneOf(BUTTON_SKINS).read(value),
    controls: (value) => (isObject(value) ? value : null),
    trackpadControls: (value) => (isObject(value) ? value : null),
  },
  screen: {
    shader: (value) => oneOf(SHADERS).read(value),
    picture: (value) => (isObject(value) ? value : null),
  },
};
const GAME_CHECKS = Object.assign({}, ...Object.values(GAME_SETTINGS));

/** { [cartId]: { key: value } }, without what is unknown or damaged. */
function readGames(text) {
  const games = {};
  for (const [id, entry] of Object.entries(JSON.parse(text) || {})) {
    const known = Object.entries(GAME_CHECKS)
      .map(([key, check]) => [key, isObject(entry) && key in entry ? check(entry[key]) : null])
      .filter(([, value]) => value !== null);
    if (known.length) games[id] = Object.fromEntries(known);
  }
  return games;
}

export const useSettingsStore = defineStore("settings", () => {
  const swapButtons = stored("pico_swap_buttons", false);
  const useJoystick = stored("pico_use_joystick", true);
  const haptics = stored("pico_haptics_enabled", true);
  const hideControls = stored("pico_fullscreen", false);
  const keymap = stored("pico_keymap", { ...DEFAULT_KEYMAP }, { read: readKeymap });
  const muted = stored("pico_muted", false);
  const volume = stored("pico_volume", 1, between(0, 1));
  const buttonOpacity = stored("pico_button_opacity", 1, between(MIN_OPACITY, 1));
  const buttonSkin = stored("pico_button_skin", "classic", oneOf(BUTTON_SKINS));
  // what a tap on the picture clicks in a mouse game, 1 left or 2 right, by cart id
  const tapButtons = stored("pico_tap_buttons", {});
  // how the mouse of a game is used, "tap" or "trackpad", by cart id
  const mouseControl = stored("pico_mouse_control", {}, byCart((value) => value === "tap" || value === "trackpad"));
  // if our cursor is shown over a game, by cart id. without one, only if it draws none
  const mouseCursor = stored("pico_mouse_cursor", {}, byCart((value) => typeof value === "boolean"));
  const trackpadSpeed = stored("pico_trackpad_speed", 1, between(0.5, 2));
  // that it was explained once
  const trackpadHint = stored("pico_trackpad_hint", false);
  const mixAudio = stored("pico_mix_audio", false);
  const autoResume = stored("pico_auto_resume", false);
  // keep the last seconds of a game, to go back to
  const rewind = stored("pico_rewind", true);
  const hideStarters = stored("pico_hide_starters", false);
  const shader = stored("pico_shader", "off", oneOf(SHADERS));
  const sortBy = stored("pico_sort", "lastPlayed", oneOf(["lastPlayed", "name", "newest", "oldest", "playCount"]));
  // who plays with what, 0 is player 1. gamepads count up from the first
  const touchPlayers = stored("pico_touch_players", [0], { read: readPlayers });
  const keyboardPlayer = stored("pico_keyboard_player", 0, { read: readPlayer });
  const gamepadPlayer = stored("pico_gamepad_player", 0, { read: readPlayer });
  // moved touch controls by kind of screen, see layoutName in input/layout.js
  const controls = stored("pico_controls", { portrait: {}, landscape: {} });
  // the same for what a trackpad has
  const trackpadControls = stored("pico_trackpad_controls", { portrait: {}, landscape: {} });
  // and for where the picture is, see placePicture
  const picture = stored("pico_picture", {}, { read: (text) => (isObject(JSON.parse(text)) ? JSON.parse(text) : null) });
  // what differs for single games, see forGame
  const gameSettings = stored("pico_game_settings", {}, { read: readGames });

  /**
   * The settings in effect for a game: its own where it has them, else the
   * ones for all games. Writing goes to the same place. Without a game, or for
   * the test cart, these are the ones for all games.
   */
  function forGame(id) {
    const canOwn = !!id && id !== TEST_CART;
    const all = () => useSettingsStore();
    const entry = () => (canOwn && gameSettings.value[id]) || {};
    const keysOf = (page) => Object.keys(GAME_SETTINGS[page]);
    const isOwn = (page) => keysOf(page).some((key) => key in entry());
    const keep = (values) => {
      const games = { ...gameSettings.value, [id]: values };
      if (!Object.keys(values).length) delete games[id];
      gameSettings.value = games;
    };

    const game = {
      canOwn,
      isOwn,
      differs: (page) =>
        keysOf(page).some((key) => key in entry() && JSON.stringify(entry()[key]) !== JSON.stringify(all()[key])),
      /** On starts with a copy of what is in effect, off forgets it. */
      setOwn(page, on) {
        if (!canOwn) return;
        const values = { ...entry() };
        for (const key of keysOf(page)) {
          if (on) values[key] = JSON.parse(JSON.stringify(all()[key]));
          else delete values[key];
        }
        keep(values);
      },
    };
    for (const page of Object.keys(GAME_SETTINGS)) {
      for (const key of keysOf(page)) {
        Object.defineProperty(game, key, {
          get: () => entry()[key] ?? all()[key],
          set(value) {
            if (isOwn(page)) keep({ ...entry(), [key]: value });
            else all()[key] = value;
          },
        });
      }
    }
    return game;
  }

  /** For games that were deleted. */
  const forgetGame = (id) => {
    const { [id]: gone, ...rest } = gameSettings.value;
    if (gone) gameSettings.value = rest;
  };
  const forgetGames = () => {
    gameSettings.value = {};
  };

  const bindKey = (code, bit, { keep = false } = {}) => {
    keymap.value = { ...keymap.value, [code]: (keep ? keymap.value[code] || 0 : 0) | bit };
  };
  const unbindKey = (code, bit) => {
    const { [code]: mask = 0, ...rest } = keymap.value;
    keymap.value = mask & ~bit ? { ...rest, [code]: mask & ~bit } : rest;
  };
  const resetKeymap = () => {
    keymap.value = { ...DEFAULT_KEYMAP };
  };
  const keysFor = (bit) => Object.keys(keymap.value).filter((code) => keymap.value[code] & bit);
  const buttonsOf = (code) =>
    Object.keys(PicoButton).filter((name) => (keymap.value[code] || 0) & PicoButton[name]);

  return {
    swapButtons,
    useJoystick,
    haptics,
    hideControls,
    keymap,
    muted,
    volume,
    buttonOpacity,
    buttonSkin,
    tapButtons,
    mouseControl,
    mouseCursor,
    trackpadSpeed,
    trackpadHint,
    mixAudio,
    autoResume,
    rewind,
    hideStarters,
    shader,
    sortBy,
    touchPlayers,
    keyboardPlayer,
    gamepadPlayer,
    controls,
    trackpadControls,
    picture,
    forGame,
    forgetGame,
    forgetGames,
    bindKey,
    unbindKey,
    resetKeymap,
    keysFor,
    buttonsOf,
  };
});
