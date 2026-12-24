// the engine's button bits
export const PicoButton = Object.freeze({
  LEFT: 1,
  RIGHT: 2,
  UP: 4,
  DOWN: 8,
  O: 16,
  X: 32,
  PAUSE: 64,
});

/** Keyboard: KeyboardEvent.code -> button bits. */
export const DEFAULT_KEYMAP = Object.freeze({
  ArrowLeft: PicoButton.LEFT,
  ArrowRight: PicoButton.RIGHT,
  ArrowUp: PicoButton.UP,
  ArrowDown: PicoButton.DOWN,
  KeyZ: PicoButton.O,
  KeyC: PicoButton.O,
  KeyN: PicoButton.O,
  KeyX: PicoButton.X,
  KeyV: PicoButton.X,
  KeyM: PicoButton.X,
  Enter: PicoButton.PAUSE,
  KeyP: PicoButton.PAUSE,
});
