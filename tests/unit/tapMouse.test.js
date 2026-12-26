import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AIM_TIME, PRESS_TIME, TapMouse } from "../../src/input/TapMouse";

describe("taps as mouse clicks", () => {
  let sent;
  let mouse;
  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    mouse = new TapMouse((...args) => sent.push(args));
  });
  afterEach(() => vi.useRealTimers());
  const wait = (time) => vi.advanceTimersByTime(time);

  test("the position first, and held long enough", () => {
    mouse.down(1, 10, 20, 2);
    mouse.up(1);
    expect(sent).toEqual([[10, 20, 0]]);
    wait(AIM_TIME);
    expect(sent.at(-1)).toEqual([10, 20, 2]);
    wait(PRESS_TIME - 1);
    expect(sent.at(-1)).toEqual([10, 20, 2]);
    wait(1);
    expect(sent.at(-1)).toEqual([10, 20, 0]);
  });

  test("holding and dragging", () => {
    mouse.down(1, 1, 1, 1);
    wait(1000);
    mouse.move(1, 5, 6);
    expect(sent.at(-1)).toEqual([5, 6, 1]);
    mouse.up(1);
    wait(0);
    expect(sent.at(-1)).toEqual([5, 6, 0]);
  });

  test("two fingers click the other button, only where there is one", () => {
    mouse.down(1, 1, 1, 2, true);
    mouse.down(2, 50, 50, 2, true);
    mouse.move(2, 60, 60);
    wait(AIM_TIME);
    expect(sent.at(-1)).toEqual([1, 1, 1]);
    mouse.up(2);
    mouse.up(1);
    wait(1000);
    mouse.down(1, 1, 1, 1);
    mouse.down(2, 2, 2, 1);
    wait(AIM_TIME);
    expect(sent.at(-1)).toEqual([1, 1, 1]);
  });

  test("quick taps come one after the other", () => {
    for (const x of [1, 2]) {
      mouse.down(1, x, x, 1);
      mouse.up(1);
    }
    wait(1000);
    expect(sent).toEqual([
      [1, 1, 0],
      [1, 1, 1],
      [1, 1, 0],
      [2, 2, 0],
      [2, 2, 1],
      [2, 2, 0],
    ]);
  });

  test("nothing is left pressed after a pause", () => {
    mouse.down(1, 3, 4, 1);
    wait(AIM_TIME);
    mouse.reset();
    expect(sent.at(-1)).toEqual([3, 4, 0]);
    const count = sent.length;
    mouse.up(1);
    wait(1000);
    expect(sent).toHaveLength(count);
  });
});
