import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEAD_ZONE, GAIN, gainAt, Trackpad } from "../../src/input/Trackpad";
import { PRESS_TIME } from "../../src/input/TapMouse";

let sent, pad, time, feels;
beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  feels = 0;
  time = 0;
  pad = new Trackpad((x, y, buttons) => sent.push([Math.round(x), Math.round(y), buttons]), { onFeel: () => feels++ });
});
afterEach(() => vi.useRealTimers());

const wait = (ms) => {
  time += ms;
  vi.advanceTimersByTime(ms);
};
const at = () => [Math.round(pad.x), Math.round(pad.y)];
/** A finger that slides, `speed` in CSS pixels per second. */
const slide = (id, from, to, speed = 300) => {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const steps = Math.max(1, Math.round((distance / speed) * 60));
  for (let i = 1; i <= steps; i++) {
    wait(16);
    pad.move(id, from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps, time);
  }
};
const down = (id, x = 100, y = 100) => pad.down(id, x, y, time);
const up = (id, cancelled) => pad.up(id, time, cancelled);
const tap = (id = 1) => {
  down(id);
  wait(50);
  up(id);
};
/** The buttons the cart would see, each change once. */
const changes = () => sent.map((s) => s[2]).filter((b, i, all) => b !== (i ? all[i - 1] : 0));

describe("moving", () => {
  it("is relative, and faster the faster the finger is", () => {
    expect(gainAt(0)).toBe(GAIN.slow);
    expect(gainAt(5000)).toBe(GAIN.fast);
    let before = 0;
    for (let speed = 0; speed <= 800; speed += 5) {
      // without steps
      if (speed) expect(gainAt(speed) - before).toBeLessThan(0.02);
      expect(gainAt(speed)).toBeGreaterThanOrEqual(before);
      before = gainAt(speed);
    }
    down(1, 300, 20);
    slide(1, [300, 20], [320, 20], 40);
    const slow = pad.x - 64;
    expect(slow).toBeGreaterThan(2);
    expect(slow).toBeLessThan(6);
    up(1);
    pad.place(0, 64);
    down(1);
    slide(1, [100, 100], [200, 100], 900);
    expect(at()).toEqual([expect.any(Number), 64]);
    // one swipe of 100 pixels crosses the picture
    expect(pad.x).toBeGreaterThan(115);
  });

  it("hits a single pixel", () => {
    down(1);
    slide(1, [100, 100], [107, 100], 30);
    expect(at()).toEqual([65, 64]);
  });

  it("reaches 0 and 127 on both axes, and turns around at once", () => {
    for (const [dx, dy, x, y] of [[1, 1, 127, 127], [-1, -1, 0, 0]]) {
      down(1);
      slide(1, [100, 100], [100 + 400 * dx, 100 + 400 * dy], 900);
      expect([pad.x, pad.y]).toEqual([x, y]);
      up(1);
    }
    down(1);
    slide(1, [100, 100], [-300, 100], 900);
    slide(1, [-300, 100], [-290, 100], 300);
    expect(pad.x).toBeGreaterThan(1);
  });

  it("ignores the roll of a finger that lands, rests and lifts", () => {
    down(1);
    wait(16);
    pad.move(1, 101.5, 101, time);
    up(1);
    expect(at()).toEqual([64, 64]);
    down(1);
    slide(1, [100, 100], [160, 100]);
    const rested = pad.x;
    wait(300);
    pad.move(1, 161.5, 100.5, time);
    wait(20);
    up(1);
    expect(pad.x).toBe(rested);
  });

  it("does not jump when a finger lifts, or with a second one", () => {
    down(1);
    down(2, 250, 100);
    slide(2, [250, 100], [300, 100]);
    expect(at()).toEqual([64, 64]);
    slide(1, [100, 100], [130, 100]);
    const x = pad.x;
    up(1);
    wait(16);
    pad.move(2, 301, 100, time);
    expect(pad.x).toBe(x);
    slide(2, [301, 100], [330, 100]);
    expect(pad.x).toBeGreaterThan(x);
  });

  it("goes at the speed of the setting", () => {
    let factor = 1;
    pad = new Trackpad(() => {}, { speed: () => factor });
    const far = () => {
      pad.place(0, 0);
      down(1);
      slide(1, [100, 100], [130, 100], 100);
      up(1);
      wait(500);
      return pad.x;
    };
    const usual = far();
    factor = 2;
    expect(far()).toBeCloseTo(usual * 2);
  });
});

describe("clicks", () => {
  it("a tap clicks left, long enough to be seen", () => {
    tap();
    expect(changes()).toEqual([1]);
    wait(PRESS_TIME - 1);
    expect(pad.mask).toBe(1);
    wait(1);
    expect(changes()).toEqual([1, 0]);
    expect(at()).toEqual([64, 64]);
    expect(feels).toBe(1);
  });

  it("two fingers click right", () => {
    down(1);
    wait(30);
    down(2, 160, 100);
    wait(50);
    up(2);
    up(1);
    wait(500);
    expect(changes()).toEqual([2, 0]);
  });

  it("a finger that moved, stayed or was taken away clicks nothing", () => {
    down(1);
    slide(1, [100, 100], [140, 100]);
    up(1);
    down(1);
    wait(600);
    up(1);
    down(1);
    wait(40);
    up(1, true);
    wait(500);
    expect(changes()).toEqual([]);
  });

  it("two quick taps are two clicks, with the button up in between", () => {
    tap();
    wait(30);
    tap();
    wait(500);
    expect(changes()).toEqual([1, 0, 1, 0]);
  });

  it("tap, then hold and move drags until lifted", () => {
    tap();
    wait(80);
    down(1);
    slide(1, [100, 100], [160, 100], 200);
    wait(300);
    expect(pad.mask).toBe(1);
    const x = pad.x;
    expect(x).toBeGreaterThan(70);
    up(1);
    wait(500);
    expect(changes()).toEqual([1, 0, 1, 0]);
    // it moved with the button down
    expect(sent.at(-1)).toEqual([Math.round(x), 64, 0]);
    expect(sent.filter((s) => s[2] === 1 && s[0] > 70).length).toBeGreaterThan(0);
  });

  it("the drag starts where the cursor was", () => {
    tap();
    wait(300 - 50);
    down(1);
    slide(1, [100, 100], [200, 100], 900);
    const first = sent.findIndex((s, i) => s[2] === 1 && i > 1);
    expect(sent[first]).toEqual([64, 64, 1]);
    wait(100);
    expect(pad.x).toBeGreaterThan(100);
    up(1);
  });

  it("buttons are held while another finger moves and lifts", () => {
    pad.press(1, "thumb");
    down(1);
    slide(1, [100, 100], [130, 100]);
    up(1);
    tap();
    wait(500);
    expect(pad.mask).toBe(1);
    pad.press(2, "other");
    expect(pad.mask).toBe(3);
    pad.release(1, "thumb");
    pad.release(2, "other");
    wait(500);
    expect(pad.mask).toBe(0);
  });

  it("reset lets go of everything and keeps the place", () => {
    pad.press(1, "thumb");
    pad.press(2, "other");
    tap();
    down(3);
    slide(3, [100, 100], [130, 100]);
    const where = at();
    pad.reset();
    expect(sent.at(-1)).toEqual([...where, 0]);
    const count = sent.length;
    wait(1000);
    slide(3, [130, 100], [190, 100]);
    pad.release(1, "thumb");
    up(3);
    wait(1000);
    expect(sent).toHaveLength(count);
    expect(at()).toEqual(where);
  });
});

describe("right stick", () => {
  const push = (x, y, ms, frame = 16) => {
    for (let t = 0; t < ms; t += frame) {
      wait(frame);
      pad.stick(x, y, time);
    }
  };

  it("does nothing near the middle", () => {
    push(DEAD_ZONE * 0.7, DEAD_ZONE * 0.6, 1000);
    expect(sent).toEqual([]);
  });

  it("can move one pixel, and crosses the picture in under a second", () => {
    push(0.25, 0, 110);
    expect(at()).toEqual([65, 64]);
    pad.place(0, 0);
    pad.stick(0, 0, time);
    push(1, 0, 800);
    expect(pad.x).toBe(127);
  });

  it("is as fast however often it is read", () => {
    const far = (frame) => {
      pad.stick(0, 0, time);
      push(0.6, 0, frame, frame);
      pad.place(0, 64);
      push(0.6, 0, 480, frame);
      return pad.x;
    };
    expect(far(32)).toBeCloseTo(far(8));
  });
});
