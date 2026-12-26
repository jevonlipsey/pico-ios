import { beforeEach, describe, expect, it, vi } from "vitest";
import { PicoButton } from "../../src/input/buttons";
import { directionOf } from "../../src/input/direction";
import { InputManager } from "../../src/input/InputManager";
import { placeControls } from "../../src/input/layout";

const { LEFT, RIGHT, UP, DOWN, O, X, PAUSE } = PicoButton;

let input, pads, time, frames;
beforeEach(() => {
  pads = [];
  time = 0;
  vi.stubGlobal("navigator", { getGamepads: () => pads });
  vi.stubGlobal("document", { activeElement: null });
  vi.stubGlobal("performance", { now: () => time });
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (work) => frames.push(work));
  input = new InputManager();
});

const pad = (...pressed) => ({
  connected: true,
  axes: [0, 0],
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
});
const key = (type, code, more) =>
  input.handleKey({ isTrusted: true, type, code, preventDefault() {}, ...more });
const press = (code) => (key("keydown", code), key("keyup", code));

describe("polling", () => {
  const runFrame = () => frames.splice(0).forEach((work) => work());

  it("rests while nothing is held and no gamepad is there", () => {
    input.wake();
    runFrame();
    expect(frames).toHaveLength(0);
    key("keydown", "ArrowDown");
    runFrame();
    expect(frames).toHaveLength(1);
    key("keyup", "ArrowDown");
    runFrame();
    expect(frames).toHaveLength(0);
    pads = [pad()];
    input.wake();
    input.wake();
    for (let i = 0; i < 3; i++) runFrame();
    expect(frames).toHaveLength(1);
  });
});

describe("menus", () => {
  it("sends each press once, also when the handler fails", () => {
    const events = [];
    input.addLayer((e) => {
      events.push(e);
      throw new Error("broken screen");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    key("keydown", "Enter");
    for (let i = 0; i < 20; i++) input.poll();
    key("keyup", "Enter");
    press("KeyX");
    press("ArrowLeft");
    expect(events).toEqual(["confirm", "back", "nav-left"]);
  });

  it("repeats directions that are held", () => {
    const events = [];
    input.addLayer((e) => events.push(e));
    key("keydown", "ArrowDown");
    for (time = 0; time <= 650; time += 10) input.poll();
    expect(events).toEqual(["nav-down", "nav-down", "nav-down", "nav-down"].slice(0, events.length));
    expect(events.length).toBeGreaterThanOrEqual(3);
  });

  it("only the top layer gets events, and one press does not reach two", () => {
    const events = [];
    input.addLayer((e) => events.push(`library ${e}`));
    let close;
    const open = () => {
      close = input.addLayer((e) => {
        events.push(`settings ${e}`);
        close();
      });
    };
    open();
    key("keydown", "Escape");
    input.poll();
    input.poll();
    expect(events).toEqual(["settings back"]);
    key("keyup", "Escape");
    press("Escape");
    expect(events).toEqual(["settings back", "library back"]);
  });

  it("leaves typing alone", () => {
    const events = [];
    input.addLayer((e) => events.push(e));
    document.activeElement = { matches: () => true, blur: vi.fn() };
    press("KeyX");
    press("Enter");
    expect(events).toEqual([]);
    key("keydown", "Escape");
    expect(document.activeElement.blur).toHaveBeenCalled();
  });
});

describe("games", () => {
  let masks, events, remove;
  const start = () => {
    events = [];
    remove = input.addGameLayer({ onButtons: (m) => (masks = m), onEvent: (e) => events.push(e) });
  };

  it("merges keyboard, touch and the first gamepad", () => {
    start();
    pads = [pad(14)];
    input.setTouch(O);
    key("keydown", "ArrowUp");
    expect(masks[0]).toBe(LEFT | O | UP);
    key("keyup", "ArrowUp");
    input.setTouch(0);
    pads = [];
    input.poll();
    expect(masks[0]).toBe(0);
  });

  it("gives every gamepad its own player", () => {
    start();
    pads = [null, pad(0), pad(1), pad(9)];
    input.poll();
    expect(masks.slice(0, 4)).toEqual([O, X, PAUSE, 0]);
    input.configure({ swapButtons: true });
    pads = [pad(), pad()];
    input.poll();
    pads = [pad(0), pad(1)];
    input.poll();
    expect(masks.slice(0, 2)).toEqual([X, O]);
  });

  it("lets everything be another player", () => {
    start();
    input.configure({ players: { keyboard: 3, gamepad: 1 } });
    pads = [pad(14), pad(15)];
    input.setTouch(O, 2);
    input.setRemote(7, X);
    key("keydown", "ArrowUp");
    expect(masks).toEqual([0, LEFT, RIGHT | O, UP, 0, 0, 0, X]);
    input.configure({ players: { keyboard: 0, gamepad: 7 } });
    input.poll();
    expect(masks).toEqual([UP, 0, O, 0, 0, 0, 0, X | LEFT]);
  });

  it("does not pass on the press that started the game or closed the menu", () => {
    pads = [pad(0)];
    start();
    input.poll();
    expect(masks[0]).toBe(0);
    pads = [pad(0, 14)];
    input.poll();
    expect(masks[0]).toBe(LEFT);
    pads = [pad()];
    input.poll();
    pads = [pad(0)];
    input.poll();
    expect(masks[0]).toBe(O);
  });

  it("releases everything when a menu opens on top", () => {
    start();
    key("keydown", "ArrowRight");
    expect(masks[0]).toBe(RIGHT);
    const close = input.addLayer(() => {});
    expect(masks[0]).toBe(0);
    close();
    expect(masks[0]).toBe(0);
    key("keyup", "ArrowRight");
    key("keydown", "ArrowRight");
    expect(masks[0]).toBe(RIGHT);
    remove();
    expect(masks[0]).toBe(0);
  });

  it("opens the menu and fast-forwards while held", () => {
    start();
    press("Escape");
    pads = [pad(7)];
    input.poll();
    input.poll();
    pads = [pad(8)];
    input.poll();
    expect(events).toEqual(["menu", "fast-on", "fast-off", "menu"]);
  });

  it("rewinds while held, and stops when a menu opens on top", () => {
    start();
    pads = [pad(6)];
    input.poll();
    input.poll();
    pads = [pad()];
    input.poll();
    key("keydown", "Backspace");
    input.addLayer(() => {});
    expect(events).toEqual(["rewind-on", "rewind-off", "rewind-on", "rewind-off"]);
  });

  it("uses a new keymap right away, also while a key is held", () => {
    start();
    key("keydown", "KeyZ");
    expect(masks[0]).toBe(O);
    input.configure({ keymap: { KeyZ: X } });
    input.poll();
    expect(masks[0]).toBe(X);
  });

  it("lets go when the app loses focus", () => {
    start();
    key("keydown", "ArrowDown");
    expect(masks[0]).toBe(DOWN);
    input.releaseAll();
    expect(masks[0]).toBe(0);
  });
});

describe("directionOf", () => {
  const at = (degrees, current) => {
    const r = (degrees * Math.PI) / 180;
    return directionOf(Math.cos(r) * 50, Math.sin(r) * 50, current);
  };
  it.each([
    [0, RIGHT],
    [350, RIGHT],
    [45, RIGHT | DOWN],
    [90, DOWN],
    [135, LEFT | DOWN],
    [180, LEFT],
    [225, LEFT | UP],
    [270, UP],
    [315, RIGHT | UP],
  ])("%i degrees", (degrees, mask) => expect(at(degrees)).toBe(mask));

  it("sticks to the current direction at the border", () => {
    expect(at(35)).toBe(RIGHT | DOWN);
    expect(at(35, RIGHT)).toBe(RIGHT);
    expect(at(30, RIGHT | DOWN)).toBe(RIGHT | DOWN);
  });
});

describe("places of the touch controls", () => {
  const CORNERS = ["rewind", "fast"];

  it.each([
    [393, 340, true],
    [734, 372, false],
    [1156, 800, false],
  ])("rewind and fast forward are in the corners of a %i x %i screen", (width, height, isPortrait) => {
    const { rewind, fast, ...others } = placeControls(width, height, isPortrait, {}, [0], CORNERS);
    expect(rewind.x).toBeLessThan(width * 0.12);
    expect(rewind.y).toBeGreaterThan(height * 0.85);
    expect(fast.x).toBeCloseTo(width - rewind.x);
    // nothing else moved because of them
    expect(others).toEqual(placeControls(width, height, isPortrait));
  });

  it("they give way to what was moved into the corner before there was one", () => {
    const moved = { menu: { x: 0.1, y: 0.95 }, lower: { x: 0.9, y: 0.85, scale: 1.4 } };
    const places = placeControls(393, 340, true, moved, [0], CORNERS);
    const { rewind, fast, ...others } = places;
    expect(others).toEqual(placeControls(393, 340, true, moved));
    for (const corner of [rewind, fast]) {
      for (const other of Object.values(others)) expect(overlaps(corner, other)).toBe(false);
    }
    // unless the player put them there
    const mine = placeControls(393, 340, true, { ...moved, rewind: { x: 0.1, y: 0.95 } }, [0], CORNERS);
    expect(overlaps(mine.rewind, mine.menu)).toBe(true);
  });

  const overlaps = (a, b) =>
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 1 && Math.abs(a.y - b.y) < (a.height + b.height) / 2 - 1;

  it.each([
    [390, 420, true],
    [844, 390, false],
    [320, 250, true],
    [1180, 820, false],
  ])("do not overlap or leave a %i x %i screen, for up to 4 players", (width, height, isPortrait) => {
    const all = [[0], [0, 1], [1, 3, 5], [0, 1, 2, 3]].flatMap((players) => [[players, []], [players, ["rewind", "fast"]]]);
    for (const [players, corners] of all) {
      const places = Object.values(placeControls(width, height, isPortrait, {}, players, corners));
      expect(places).toHaveLength(players.length * 3 + 2 + corners.length);
      places.forEach((place, i) => {
        expect(place.x - place.width / 2).toBeGreaterThanOrEqual(-0.1);
        expect(place.y + place.height / 2).toBeLessThanOrEqual(height + 0.1);
        places.slice(i + 1).forEach((other) => expect(overlaps(place, other)).toBe(false));
      });
    }
  });
});
