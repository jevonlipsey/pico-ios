import { beforeEach, describe, expect, it, vi } from "vitest";
import { PicoButton } from "../../src/input/buttons";
import { directionOf } from "../../src/input/direction";
import { InputManager } from "../../src/input/InputManager";
import { isPortraitLayout, placeControls } from "../../src/input/layout";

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
  const SHOULDERS = ["rewind", "fast"];
  /** The areas of the player on real screens, like usePlayLayout makes them. */
  const screen = (width, height, { top = 0, bottom = 0, side = 0 } = {}) => {
    const isPortrait = isPortraitLayout(width, height);
    const game = Math.min(width, height);
    const [left, start] = isPortrait ? [0, Math.max(top, 30) + game] : [Math.max(side, 12), 0];
    const end = isPortrait ? Math.max(bottom, 12) : bottom;
    const y = isPortrait ? start - game / 2 : height / 2;
    return {
      area: [width - 2 * left, height - start - end, isPortrait],
      space: { picture: { x: width / 2 - left, y: y - start, width: game, height: game }, top: Math.max(0, top - start) },
    };
  };
  const phone = { top: 59, bottom: 34 };
  const sideways = { bottom: 21, side: 59 };
  const tablet = { top: 24, bottom: 20 };
  const SCREENS = [
    ["iPhone SE", 375, 667, { top: 20 }],
    ["iPhone SE sideways", 667, 375],
    ["iPhone", 393, 852, phone],
    ["iPhone sideways", 852, 393, sideways],
    ["Pro Max", 440, 956, phone],
    ["Pro Max sideways", 956, 440, sideways],
    ["iPad mini", 744, 1133, tablet],
    ["iPad mini sideways", 1133, 744, tablet],
    ["old iPad", 768, 1024, { top: 20 }],
    ["old iPad sideways", 1024, 768, { top: 20 }],
    ["large iPad", 1032, 1376, tablet],
    ["large iPad sideways", 1376, 1032, tablet],
    ["a third of an iPad", 375, 1032, tablet],
    ["half of an iPad", 590, 820, tablet],
  ];

  it.each(SCREENS)("rewind and fast forward are shoulder buttons: %s", (_, width, height, insets) => {
    const { area, space } = screen(width, height, insets);
    const { rewind, fast, ...others } = placeControls(...area, {}, [0], SHOULDERS, space);
    expect(rewind.x - rewind.width / 2).toBe(area[2] ? 18 : 8);
    expect(rewind.y - rewind.height / 2 - space.top).toBe(10);
    expect(rewind.width / rewind.height).toBeGreaterThan(1.8);
    expect(rewind.width).toBeGreaterThanOrEqual(56);
    expect(rewind.width).toBeLessThanOrEqual(84);
    expect(rewind.height).toBeGreaterThanOrEqual(24);
    // mirrored
    expect(fast).toEqual({ ...rewind, x: area[0] - rewind.x });
    for (const shoulder of [rewind, fast]) {
      expect(overlaps(shoulder, space.picture)).toBe(false);
      for (const other of Object.values(others)) expect(overlaps(shoulder, other)).toBe(false);
    }
    // nothing else moved because of them
    expect(others).toEqual(placeControls(...area));
  });

  it("they stay clear of everything with up to 4 players too", () => {
    for (const [name, width, height, insets] of SCREENS) {
      const { area, space } = screen(width, height, insets);
      for (const players of [[0, 1], [0, 1, 2], [0, 1, 2, 3]]) {
        const { rewind, fast, ...others } = placeControls(...area, {}, players, SHOULDERS, space);
        for (const shoulder of [rewind, fast]) {
          const where = `${name}, ${players.length} players`;
          expect(shoulder === rewind, where).toBe(shoulder.x < area[0] / 2);
          expect(Math.min(shoulder.width / 1.5, shoulder.height), where).toBeGreaterThanOrEqual(24);
          // three D-pads fill the sides of the smallest phone, so there it covers a little of the corner
          const isFull = where === "iPhone SE sideways, 3 players";
          const game = isFull ? { ...space.picture, width: space.picture.width - 40 } : space.picture;
          expect(overlaps(shoulder, game), where).toBe(false);
          for (const other of Object.values(others)) expect(overlaps(shoulder, other), where).toBe(false);
        }
        expect(others).toEqual(placeControls(...area, {}, players));
      }
    }
  });

  it("where the game takes the whole width, only it is below them", () => {
    const { area, space } = screen(795, 820, tablet);
    const { rewind, fast, ...others } = placeControls(...area, {}, [0], SHOULDERS, space);
    expect(rewind.x).toBeLessThan(80);
    expect(fast.x).toBeCloseTo(area[0] - rewind.x);
    for (const other of Object.values(others)) expect(overlaps(rewind, other)).toBe(false);
  });

  it("they give way to what was moved there before there were any", () => {
    const { area, space } = screen(393, 852, phone);
    const moved = { menu: { x: 0.1, y: 0.06 }, lower: { x: 0.9, y: 0.1, scale: 1.2 } };
    const { rewind, fast, ...others } = placeControls(...area, moved, [0], SHOULDERS, space);
    expect(others).toEqual(placeControls(...area, moved));
    for (const shoulder of [rewind, fast]) {
      for (const other of Object.values(others)) expect(overlaps(shoulder, other)).toBe(false);
    }
    // unless the player put them there, and then nothing else moves them
    const mine = { rewind: { x: 0.3, y: 0.5, scale: 1.2 } };
    const alone = placeControls(...area, mine, [0], SHOULDERS, space);
    expect(alone.rewind.x).toBeCloseTo(0.3 * area[0]);
    expect(placeControls(...area, { ...mine, dpad: { x: 0.3, y: 0.5 } }, [0], SHOULDERS, space).rewind).toEqual(alone.rewind);
    expect(alone.fast).toEqual(placeControls(...area, {}, [0], SHOULDERS, space).fast);
  });

  describe("with a trackpad", () => {
    const PAD = ["pad", "clickleft", "clickright"];
    const covers = (a, b) => overlaps(a, b) && a !== b;
    const inside = (place, [width, height]) =>
      place.x - place.width / 2 >= -0.1 &&
      place.x + place.width / 2 <= width + 0.1 &&
      place.y - place.height / 2 >= -0.1 &&
      place.y + place.height / 2 <= height + 0.1;

    it.each(SCREENS)("nothing overlaps, and the picture stays free: %s", (name, width, height, insets) => {
      const { area, space } = screen(width, height, insets);
      const usual = placeControls(...area, {}, [0], SHOULDERS, space);
      const on = placeControls(...area, {}, [0], SHOULDERS, space, "on");
      const off = placeControls(...area, {}, [0], SHOULDERS, space, "off");
      expect(Object.keys(on).sort()).toEqual(["clickleft", "clickright", "fast", "menu", "pad", "rewind", "start", "switch"]);
      // what stays is where it was, and the switch is at one place
      for (const stays of ["menu", "start", "rewind", "fast"]) expect(on[stays]).toEqual(usual[stays]);
      expect(off).toEqual({ ...usual, switch: on.switch });
      for (const places of [on, off]) {
        const all = Object.entries(places);
        for (const [a, place] of all) {
          expect(inside(place, area), a).toBe(true);
          for (const [b, other] of all) {
            // O and X are close, as before
            if (a !== b && ![a, b].every((n) => ["upper", "lower"].includes(n))) expect(covers(place, other), `${a} ${b}`).toBe(false);
          }
        }
      }
      for (const control of [...PAD, "switch"]) expect(overlaps(on[control], space.picture), control).toBe(false);
      // comfortable, and no larger than that
      expect(on.pad.width).toBeGreaterThanOrEqual(72);
      expect(on.pad.height).toBeGreaterThanOrEqual(72);
      expect(on.pad.width).toBeLessThanOrEqual(usual.dpad.width * 1.2 + 0.1);
      expect(on.pad.height).toBeLessThanOrEqual(usual.dpad.width * 1.1 + 0.1);
      expect(on.clickleft.width).toBeGreaterThanOrEqual(40);
      expect(on.clickleft.width).toBeLessThanOrEqual(usual.lower.width);
      // the pad is left of the buttons, the left click not right of the right one
      expect(on.pad.x).toBeLessThan(on.clickleft.x);
      expect(on.clickleft.x).toBeLessThanOrEqual(on.clickright.x);
    });

    it("leaves room with up to 4 players too", () => {
      for (const [, width, height, insets] of SCREENS) {
        const { area, space } = screen(width, height, insets);
        for (const players of [[0, 1], [0, 1, 2], [0, 1, 2, 3]]) {
          const places = placeControls(...area, {}, players, SHOULDERS, space, "on");
          expect(places.dpad).toBeUndefined();
          expect(places["p2.dpad"]).toBeDefined();
          for (const control of [...PAD, "switch"]) {
            expect(inside(places[control], area)).toBe(true);
          }
        }
      }
    });

    it("can be moved and made smaller, and rewind and fast forward stay where they are", () => {
      const { area, space } = screen(393, 852, phone);
      const moved = { pad: { x: 0.5, y: 0.5, scale: 0.5 }, switch: { x: 0.5, y: 0.9 }, clickleft: { scale: 1.5 } };
      const usual = placeControls(...area, {}, [0], SHOULDERS, space, "on");
      const places = placeControls(...area, moved, [0], SHOULDERS, space, "on");
      expect(places.pad.x).toBeCloseTo(area[0] / 2);
      expect(places.pad.width).toBeCloseTo(usual.pad.width / 2, -1);
      expect(places.switch.y).toBeCloseTo(area[1] * 0.9);
      expect(places.clickleft.width).toBeCloseTo(usual.clickleft.width * 1.5);
      expect([places.rewind, places.fast]).toEqual([usual.rewind, usual.fast]);
    });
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
    for (const [players, shoulders] of all) {
      const places = Object.values(placeControls(width, height, isPortrait, {}, players, shoulders));
      expect(places).toHaveLength(players.length * 3 + 2 + shoulders.length);
      places.forEach((place, i) => {
        expect(place.x - place.width / 2).toBeGreaterThanOrEqual(-0.1);
        expect(place.y + place.height / 2).toBeLessThanOrEqual(height + 0.1);
        places.slice(i + 1).forEach((other) => expect(overlaps(place, other)).toBe(false));
      });
    }
  });
});
