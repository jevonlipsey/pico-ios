import { describe, expect, it } from "vitest";
import { GAME_SPEEDS, nextGameSpeed } from "../../src/engine/useGame";

describe("game speed", () => {
  it("cycles slower and faster options", () => {
    expect(GAME_SPEEDS).toEqual([0.25, 0.5, 0.75, 1, 2, 4]);
    expect(nextGameSpeed(1)).toBe(2);
    expect(nextGameSpeed(4)).toBe(0.25);
    expect(nextGameSpeed(0.75)).toBe(1);
  });
});