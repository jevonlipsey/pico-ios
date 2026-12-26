import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Spring } from "../../src/motion/spring";

describe("springs", () => {
  let now = 0;
  let frames = [];
  const run = (count) => {
    for (let i = 0; i < count; i++) {
      now += 1000 / 60;
      const [frame] = frames.splice(0);
      frame?.(now);
    }
  };
  beforeEach(() => {
    now = 0;
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (work) => frames.push(work));
    vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
    vi.stubGlobal("performance", { now: () => now });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("gets there without going too far", async () => {
    const seen = [];
    const spring = new Spring(0, (value) => seen.push(value));
    const there = spring.to(100);
    run(60);
    expect(await there).toBe(true);
    expect(seen.at(-1)).toBe(100);
    expect(Math.max(...seen)).toBeLessThan(100.5);
    expect(spring.isMoving).toBe(false);
  });

  it("keeps its speed when it is sent somewhere else", async () => {
    const spring = new Spring(0, () => {});
    const first = spring.to(100);
    run(6);
    const { velocity, value } = spring;
    expect(velocity).toBeGreaterThan(100);
    spring.to(0);
    expect(await first).toBe(false);
    expect(spring.velocity).toBe(velocity);
    run(1);
    // it still goes the old way for a moment
    expect(spring.value).toBeGreaterThan(value);
    run(80);
    expect(spring.value).toBe(0);
  });

  it("stops where it is when a finger takes it", () => {
    const seen = [];
    const spring = new Spring(0, (value) => seen.push(value));
    spring.to(100);
    run(5);
    spring.set(spring.value);
    const { value } = spring;
    run(10);
    expect(spring.value).toBe(value);
  });
});
