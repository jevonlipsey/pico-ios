import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryStorage } from "../helpers/memoryStorage";

const mocks = vi.hoisted(() => ({ storage: {} }));
vi.mock("../../src/services/storage", () => ({ storage: mocks.storage }));

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const at = (...parts) => new Date(...parts).getTime();
const stored = () => JSON.parse(mocks.storage.files.get("playtime.json").data);

let playTime, createPlayClock;
// like after starting the app again
async function restart() {
  vi.resetModules();
  ({ playTime, createPlayClock } = await import("../../src/services/playTime"));
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubEnv("TZ", "America/New_York");
  vi.setSystemTime(at(2026, 5, 15, 12));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(mocks.storage, createMemoryStorage());
  await restart();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("play time", () => {
  it("adds up per game and per day", () => {
    playTime.add("a.p8", 1000, at(2026, 5, 14, 12));
    playTime.add("a.p8", 2000, Date.now());
    playTime.add("b.p8", 5000, Date.now());
    expect(playTime.of("a.p8")).toBe(3000);
    expect(playTime.of("never.p8")).toBe(0);
    expect(playTime.total()).toBe(8000);
    expect(playTime.games()).toEqual([{ id: "b.p8", ms: 5000 }, { id: "a.p8", ms: 3000 }]);
    const week = playTime.thisWeek(Date.now());
    expect(week.days.map((d) => d.day)[0]).toBe("2026-06-09");
    expect(week.days.map((d) => d.ms)).toEqual([0, 0, 0, 0, 0, 1000, 7000]);
    expect(week.total).toBe(8000);
  });

  it("ignores nonsense", () => {
    for (const ms of [0, -5, NaN, Infinity, undefined]) playTime.add("a.p8", ms, Date.now());
    playTime.add("", 1000, Date.now());
    expect(playTime.total()).toBe(0);
  });

  it("splits what goes over midnight", () => {
    playTime.add("a.p8", 3000, at(2026, 5, 15, 0, 0, 1));
    expect(playTime.thisWeek(Date.now()).days.slice(-2)).toEqual([
      { day: "2026-06-14", ms: 2000 },
      { day: "2026-06-15", ms: 1000 },
    ]);
    expect(playTime.of("a.p8")).toBe(3000);
  });

  it("keeps the day it was played on when the time zone changes", () => {
    playTime.add("a.p8", 1000, at(2026, 5, 15, 23));
    vi.stubEnv("TZ", "Asia/Tokyo");
    // there it is already the next day
    const days = playTime.thisWeek(at(2026, 5, 16, 13)).days.slice(-2);
    expect(days).toEqual([{ day: "2026-06-15", ms: 1000 }, { day: "2026-06-16", ms: 0 }]);
  });

  it.each([
    ["spring forward", [2026, 2, 8], ["2026-03-05", "2026-03-11"]],
    ["fall back", [2026, 10, 1], ["2026-10-29", "2026-11-04"]],
  ])("has every day once around daylight saving: %s", (_, [y, m, d], [first, last]) => {
    for (let i = -3; i <= 3; i++) playTime.add("a.p8", 1000, at(y, m, d + i, 0, 30));
    // half an hour before and after midnight of the short or long day
    for (const time of [at(y, m, d + 3, 0, 30), at(y, m, d + 3, 23, 30)]) {
      const { days, total } = playTime.thisWeek(time);
      expect([days[0].day, days[6].day]).toEqual([first, last]);
      expect(new Set(days.map((x) => x.day)).size).toBe(7);
      expect(total).toBe(7000);
    }
  });

  it("is written at most once a minute, and on flush", async () => {
    const write = vi.spyOn(mocks.storage, "writeText");
    for (let i = 0; i < 59; i++) {
      playTime.add("a.p8", 1000, Date.now());
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(write).toHaveBeenCalledTimes(1);
    expect(stored().games["a.p8"]).toBe(59_000);

    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    await playTime.flush();
    expect(write).toHaveBeenCalledTimes(1);

    playTime.add("a.p8", 1000, Date.now());
    await playTime.flush();
    expect(stored().games["a.p8"]).toBe(60_000);
    expect(write.mock.calls.map(([path]) => path)).toEqual([".playtime.json.tmp", ".playtime.json.tmp"]);
    expect([...mocks.storage.files.keys()]).toEqual(["playtime.json"]);
  });

  it("adds to what was there before, also before it was read", async () => {
    playTime.add("a.p8", 1000, Date.now());
    await playTime.flush();
    await restart();
    playTime.add("a.p8", 500, Date.now());
    await playTime.load();
    expect(playTime.of("a.p8")).toBe(1500);
    expect(playTime.thisWeek(Date.now()).total).toBe(1500);
    await playTime.flush();
    expect(stored().games["a.p8"]).toBe(1500);
  });

  it("drops daily numbers after 5 weeks and keeps the total", async () => {
    playTime.add("a.p8", HOUR, at(2026, 4, 11, 12));
    playTime.add("a.p8", HOUR, at(2026, 4, 12, 12));
    await playTime.flush();
    expect(Object.keys(stored().days)).toEqual(["2026-05-12"]);
    expect(playTime.of("a.p8")).toBe(2 * HOUR);
  });

  it.each(["{", "[]", "null", '{"version":2}'])("starts over when the file is %s", async (text) => {
    await mocks.storage.writeText("playtime.json", text);
    await playTime.load();
    expect(playTime.total()).toBe(0);
    playTime.add("a.p8", 1000, Date.now());
    await playTime.flush();
    expect(stored().games).toEqual({ "a.p8": 1000 });
  });

  it("uses the temporary file if the app was closed while replacing", async () => {
    await mocks.storage.writeText(".playtime.json.tmp", '{"version":1,"games":{"a.p8":7},"days":{}}');
    await playTime.load();
    expect(playTime.of("a.p8")).toBe(7);
  });

  it("does not overwrite a file it could not read", async () => {
    await mocks.storage.writeText("playtime.json", '{"version":1,"games":{"a.p8":7},"days":{}}');
    const read = vi.spyOn(mocks.storage, "readText").mockRejectedValue(new Error("not now"));
    playTime.add("a.p8", 1, Date.now());
    await playTime.flush();
    expect(stored().games["a.p8"]).toBe(7);
    read.mockRestore();
    await playTime.flush();
    expect(stored().games["a.p8"]).toBe(8);
  });

  it("forgets one game or all", async () => {
    playTime.add("a.p8", 1000, Date.now());
    playTime.add("b.p8", 2000, Date.now());
    await playTime.forget("a.p8");
    expect(playTime.total()).toBe(2000);
    expect(playTime.thisWeek(Date.now()).games).toEqual([{ id: "b.p8", ms: 2000 }]);
    await restart();
    await playTime.reset();
    expect(playTime.total()).toBe(0);
    expect(stored()).toEqual({ version: 1, games: {}, days: {} });
  });
});

describe("play clock", () => {
  let counted, time, clock;
  beforeEach(() => {
    counted = 0;
    time = 0;
    clock = createPlayClock({ onTime: (ms) => (counted += ms), now: () => time });
  });
  const run = async (ms) => {
    for (; ms > 0; ms -= 1000) {
      time += Math.min(ms, 1000);
      await vi.advanceTimersByTimeAsync(Math.min(ms, 1000));
    }
  };

  it("counts only while it runs", async () => {
    clock.start();
    clock.start();
    await run(3500);
    clock.pause();
    expect(counted).toBe(3500);
    await run(10_000);
    clock.start();
    await run(2000);
    clock.stop();
    expect(counted).toBe(5500);
  });

  it("stays stopped", async () => {
    clock.start();
    clock.stop();
    clock.start();
    await run(3000);
    expect(counted).toBe(0);
  });

  it("leaves out sleep and jumps of the clock", async () => {
    clock.start();
    await run(2000);
    time += HOUR;
    await vi.advanceTimersByTimeAsync(1000);
    await run(1000);
    time -= HOUR;
    await vi.advanceTimersByTimeAsync(1000);
    await run(1000);
    vi.setSystemTime(Date.now() + 24 * HOUR);
    await run(1000);
    expect(counted).toBe(5000);
  });

  it("gives the time of day with each piece", async () => {
    const onTime = vi.fn();
    const real = createPlayClock({ onTime });
    real.start();
    await vi.advanceTimersByTimeAsync(1000);
    real.stop();
    expect(onTime).toHaveBeenCalledWith(1000, Date.now());
  });
});
