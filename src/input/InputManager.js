import { DEFAULT_KEYMAP, PicoButton } from "./buttons";
import { DEAD_ZONE } from "./Trackpad";

const { LEFT, RIGHT, UP, DOWN, O, X, PAUSE } = PicoButton;
const STICK = 0.35;
const REPEAT_DELAY = 400;
const REPEAT_RATE = 100;
// events of a game that also tell when they end
const HOLDS = ["fast", "rewind", "click", "altclick"];
const MOVES = ["nav-up", "nav-down", "nav-left", "nav-right"];

const isTextField = (el) =>
  !!el?.matches?.("textarea, select, [contenteditable], input:not([type=range], [type=checkbox])");

/** One gamepad with the standard layout, as plain booleans. */
function readGamepad(pad) {
  const on = (i) => !!pad.buttons[i]?.pressed;
  const [x = 0, y = 0] = pad.axes;
  return {
    left: on(14) || x < -STICK,
    right: on(15) || x > STICK,
    up: on(12) || y < -STICK,
    down: on(13) || y > STICK,
    a: on(0),
    b: on(1),
    x: on(2),
    y: on(3),
    l1: on(4),
    r1: on(5),
    l2: on(6),
    r2: on(7),
    select: on(8) || on(16),
    start: on(9),
  };
}

/*
 * Merges keyboard, gamepads and touch controls.
 *
 * Screens and overlays add themselves as layers, and only the topmost one
 * gets input. There are two kinds:
 *
 * - addLayer(handler): handler(event) with event nav-up, nav-down, nav-left,
 *   nav-right, confirm, back, edit, previous, next
 * - addGameLayer({ onButtons, onEvent, onKey }): onButtons gets a bitmask for
 *   each of the eight players, onEvent gets menu, and fast-on, fast-off,
 *   rewind-on and rewind-off for what works while it is held. A game that
 *   reads the mouse says so with wantsMouse(), and then gets the right stick in
 *   onStick(x, y), and click and altclick for R1 and L1
 *
 * When the top layer changes, whatever is held down then has to be released
 * before it counts again. So one press never does two things.
 */
export class InputManager {
  constructor() {
    this.layers = [];
    this.keymap = DEFAULT_KEYMAP;
    this.swapButtons = false;
    this.keys = new Set();
    this.touch = new Array(8).fill(0);
    this.remote = new Array(8).fill(0); // from other devices
    // which player (0 to 7) the keyboard and the first gamepad are
    this.players = { keyboard: 0, gamepad: 0 };
    this.held = new Map(); // event -> { since, repeated }
    this.blocked = new Set(); // held when the layer changed
    this.blockedButtons = new Array(8).fill(0);
    this.deviceListeners = new Set();
    this.device = "touch";
    this.frame = null;
    this.loop = this.loop.bind(this);
  }

  start() {
    if (this.stop) return;
    const onKey = (e) => this.handleKey(e);
    const release = () => this.releaseAll();
    // browsers only show a gamepad after its first press, which sends an event
    const wake = () => this.wake();
    const onVisibility = () => (document.hidden ? release() : wake());
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("gamepadconnected", wake);
    window.addEventListener("focus", wake);
    wake();
    this.stop = () => {
      cancelAnimationFrame(this.frame);
      this.frame = null;
      window.removeEventListener("gamepadconnected", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", onVisibility);
      this.stop = null;
    };
  }

  /** Polls every frame, but only while there is something to poll. */
  wake() {
    this.frame ??= requestAnimationFrame(this.loop);
  }

  loop() {
    this.frame = null;
    this.poll();
    if (this.keys.size || this.gamepads().length) this.wake();
  }

  /** @param {{keymap?: object, swapButtons?: boolean, players?: {keyboard: number, gamepad: number}}} settings */
  configure({ keymap, swapButtons, players }) {
    if (keymap) this.keymap = keymap;
    if (players) this.players = players;
    if (swapButtons !== undefined && swapButtons !== this.swapButtons) {
      this.swapButtons = swapButtons;
      this.blockHeld();
    }
  }

  // ----------------------------------------------------------------- layers

  /** Returns a function that removes the layer again. */
  addLayer(handler) {
    return this.push({ handler });
  }

  addGameLayer(game) {
    return this.push({ game });
  }

  push(layer) {
    this.layers.push(layer);
    this.topChanged(this.layers[this.layers.length - 2]);
    return () => {
      const index = this.layers.indexOf(layer);
      if (index < 0) return;
      const wasTop = index === this.layers.length - 1;
      this.layers.splice(index, 1);
      if (wasTop) this.topChanged(layer);
    };
  }

  get top() {
    return this.layers[this.layers.length - 1];
  }

  topChanged(previous) {
    previous?.game?.onButtons(new Array(8).fill(0));
    for (const event of HOLDS) if (this.held.has(event)) previous?.game?.onEvent(`${event}-off`);
    this.blockHeld();
  }

  blockHeld() {
    this.blocked = new Set(this.readEvents());
    this.blockedButtons = this.readButtons();
    this.held.clear();
  }

  // --------------------------------------------------------------- keyboard

  handleKey(e) {
    // key events made for the engine must not come back in
    if (!e.isTrusted) return;
    const down = e.type === "keydown";
    const target = document.activeElement;

    if (isTextField(target)) {
      // typing. escape, up and down leave the field
      const leaves = e.code === "Escape" || (target.matches("input") && /^Arrow(Up|Down)$/.test(e.code));
      if (!down) this.keys.delete(e.code);
      if (down && leaves) target.blur();
      if (!down || !leaves || e.code === "Escape") return;
    }
    // shortcuts of the system
    if (e.metaKey || e.altKey) return;
    // buttons reached with the tab key already work by themselves
    const isActivation = e.code === "Enter" || e.code === "Space";
    if (isActivation && target?.matches?.("button:focus-visible, a:focus-visible")) return;

    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
    this.setDevice("keyboard");

    const game = this.top?.game;
    const isUsed =
      this.keymap[e.code] ||
      /^(Arrow|Space$|Enter$|Escape$|Backspace$)/.test(e.code) ||
      (game && e.code === "Tab");
    if (isUsed || game?.onKey) e.preventDefault();
    if (game?.onKey && e.code !== "Escape") game.onKey(e);
    if (e.repeat) return;
    this.poll();
    this.wake(); // for repeating
  }

  keyMask() {
    let mask = 0;
    for (const code of this.keys) mask |= this.keymap[code] || 0;
    return mask;
  }

  // ------------------------------------------------------------------ touch

  /** Bits held on the on-screen controls of a player. */
  setTouch(mask, player = 0) {
    if (mask === this.touch[player]) return;
    this.touch[player] = mask;
    if (mask) this.setDevice("touch");
    this.poll();
  }

  /** Bits held by a player on another device. */
  setRemote(player, mask) {
    if (mask === this.remote[player]) return;
    this.remote[player] = mask;
    this.poll();
  }

  releaseAll() {
    this.keys.clear();
    this.touch.fill(0);
    this.poll();
  }

  // ---------------------------------------------------------------- reading

  /** The right stick of the first gamepad that pushes it. */
  readStick() {
    for (const pad of navigator.getGamepads?.() || []) {
      const [, , x = 0, y = 0] = (pad?.connected && pad.axes) || [];
      if (Math.hypot(x, y) > DEAD_ZONE) return [x, y];
    }
    return [0, 0];
  }

  gamepads() {
    const pads = navigator.getGamepads?.() || [];
    return [...pads].filter((pad) => pad?.connected && pad.buttons.length).map(readGamepad);
  }

  /** Every player's buttons. By default keyboard, touch and the first gamepad share one. */
  readButtons(pads = this.gamepads()) {
    const masks = new Array(8).fill(0);
    pads.slice(0, 8 - this.players.gamepad).forEach((pad, i) => {
      const player = i + this.players.gamepad;
      const [o, x] = this.swapButtons ? [pad.b || pad.x, pad.a || pad.y] : [pad.a || pad.y, pad.b || pad.x];
      masks[player] =
        (pad.left && LEFT) |
        (pad.right && RIGHT) |
        (pad.up && UP) |
        (pad.down && DOWN) |
        (o && O) |
        (x && X) |
        (pad.start && PAUSE);
    });
    masks[this.players.keyboard] |= this.keyMask();
    return masks.map((mask, i) => mask | this.touch[i] | this.remote[i]);
  }

  /** The events that are held down right now. */
  readEvents(pads = this.gamepads()) {
    const events = new Set();
    const add = (event, isOn) => isOn && events.add(event);
    const any = (name) => pads.some((pad) => pad[name]);
    const keys = this.keyMask();
    const typing = isTextField(document.activeElement);

    if (this.top?.game) {
      add("menu", any("select") || this.keys.has("Escape"));
      add("fast", any("r2") || this.keys.has("Tab"));
      add("rewind", any("l2") || this.keys.has("Backspace"));
      if (this.top.game.wantsMouse?.()) {
        add("click", any("r1"));
        add("altclick", any("l1"));
      }
      return events;
    }
    add("nav-up", any("up") || keys & UP);
    add("nav-down", any("down") || keys & DOWN);
    add("nav-left", !typing && (any("left") || keys & LEFT));
    add("nav-right", !typing && (any("right") || keys & RIGHT));
    const [confirm, back] = this.swapButtons ? ["b", "a"] : ["a", "b"];
    add("confirm", any(confirm) || keys & O || this.keys.has("Enter") || this.keys.has("Space"));
    add("back", any(back) || keys & X || this.keys.has("Escape"));
    add("edit", any("y") || this.keys.has("KeyE"));
    add("previous", any("l1"));
    add("next", any("r1"));
    return events;
  }

  // ---------------------------------------------------------------- sending

  poll() {
    const { top } = this;
    if (!top) return;
    const pads = this.gamepads();
    if (pads.some((pad) => Object.values(pad).some(Boolean))) this.setDevice("gamepad");

    const now = this.readEvents(pads);
    for (const event of this.blocked) if (!now.has(event)) this.blocked.delete(event);
    for (const event of [...this.held.keys()]) {
      if (now.has(event)) continue;
      this.held.delete(event);
      if (HOLDS.includes(event)) top.game?.onEvent(`${event}-off`);
    }

    if (top.game) {
      const masks = this.readButtons(pads);
      masks.forEach((mask, i) => {
        this.blockedButtons[i] &= mask;
        masks[i] &= ~this.blockedButtons[i];
      });
      top.game.onButtons(masks);
      if (top.game.wantsMouse?.()) {
        const [x, y] = this.readStick();
        if (x || y) this.setDevice("gamepad");
        top.game.onStick(x, y);
      }
    }

    const time = performance.now();
    for (const event of now) {
      if (this.blocked.has(event)) continue;
      const held = this.held.get(event);
      if (!held) {
        // remember it first: the handler may change layers, or fail
        this.held.set(event, { since: time, repeated: time });
        this.send(top, event);
        // the rest belongs to the new layer, which blocks what is held
        if (this.top !== top) return;
      } else if (
        MOVES.includes(event) &&
        time - held.since > REPEAT_DELAY &&
        time - held.repeated > REPEAT_RATE
      ) {
        held.repeated = time;
        this.send(top, event);
      }
    }
  }

  send(layer, event) {
    try {
      if (layer.game) layer.game.onEvent(HOLDS.includes(event) ? `${event}-on` : event);
      else layer.handler(event);
    } catch (e) {
      console.error(`[input] ${event} failed`, e);
    }
  }

  // ----------------------------------------------------------------- device

  setDevice(device) {
    if (device === this.device) return;
    this.device = device;
    this.deviceListeners.forEach((listener) => listener(device));
  }

  /** Tells which kind of input was used last: touch, keyboard or gamepad. */
  onDevice(listener) {
    this.deviceListeners.add(listener);
    return () => this.deviceListeners.delete(listener);
  }
}

export const inputManager = new InputManager();
