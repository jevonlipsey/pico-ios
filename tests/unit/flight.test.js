import { describe, expect, it } from "vitest";
import { springPath } from "../../src/motion/flight";

describe("the path of a flight", () => {
  const there = [100, 50, 1];

  it("starts and ends where it is told", () => {
    const path = springPath([0, 0, 0.3], [0, 0, 0], there);
    expect(path[0].values).toEqual([0, 0, 0.3]);
    expect(path.at(-1)).toEqual({ values: there, speeds: [0, 0, 0] });
    // half a second at most
    expect(path.length).toBeLessThan(45);
  });

  it("turns around with the speed it had", () => {
    const half = springPath([0, 0, 0.3], [0, 0, 0], there)[6];
    const back = springPath(half.values, half.speeds, [0, 0, 0.3]);
    expect(half.speeds[0]).toBeGreaterThan(0);
    // goes on a little before it comes back
    expect(back[1].values[0]).toBeGreaterThan(half.values[0]);
    expect(back.at(-1).values).toEqual([0, 0, 0.3]);
  });

  it("is done at once when it is there already", () => {
    expect(springPath(there, [0, 0, 0], there)).toHaveLength(2);
  });
});
