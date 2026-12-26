import { defineStore } from "pinia";
import { ref, watch } from "vue";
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

/** A number between these two. */
const between = (min, max) => ({
  read: (text) => {
    const value = JSON.parse(text);
    return typeof value === "number" ? Math.min(max, Math.max(min, value)) : null;
  },
});

export const SHADERS = ["off", "soft", "crt"];
export const BUTTON_SKINS = ["classic", "glass", "pixel", "outline"];
/** The lowest that the touch controls can still be found at. */
export const MIN_OPACITY = 0.5;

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
  const mixAudio = stored("pico_mix_audio", false);
  const autoResume = stored("pico_auto_resume", false);
  const hideStarters = stored("pico_hide_starters", false);
  const shader = stored("pico_shader", "off", oneOf(SHADERS));
  const sortBy = stored("pico_sort", "lastPlayed", oneOf(["lastPlayed", "name", "newest", "oldest", "playCount"]));
  // who plays with what, 0 is player 1. gamepads count up from the first
  const touchPlayers = stored("pico_touch_players", [0], { read: readPlayers });
  const keyboardPlayer = stored("pico_keyboard_player", 0, { read: readPlayer });
  const gamepadPlayer = stored("pico_gamepad_player", 0, { read: readPlayer });
  // moved touch controls, see input/layout.js
  const controls = stored("pico_controls", { portrait: {}, landscape: {} });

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
    mixAudio,
    autoResume,
    hideStarters,
    shader,
    sortBy,
    touchPlayers,
    keyboardPlayer,
    gamepadPlayer,
    controls,
    bindKey,
    unbindKey,
    resetKeymap,
    keysFor,
    buttonsOf,
  };
});
