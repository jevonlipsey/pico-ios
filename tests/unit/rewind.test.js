import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIMIT, Rewind } from "../../src/engine/Rewind";
import { Reel } from "../../src/engine/reel";
import { Tape } from "../../src/engine/Tape";
import { RewindHistory, bufferSize } from "../../src/engine/rewindHistory";
import { windingSpeed } from "../../src/engine/useRewind";

const SIZE = 3 * 4096;
const moment = (n) => {
  const buffer = new ArrayBuffer(SIZE);
  const bytes = new Uint8Array(buffer);
  bytes[5000] = n;
  if (n % 2) bytes[SIZE - 1] = n;
  return { buffer, used: SIZE - n, ticks: n * 500 };
};
const contents = ({ buffer }) => [...new Uint8Array(buffer)];

describe("the history", () => {
  it("gives back every moment exactly", () => {
    for (let back = 0; back < 6; back++) {
      const history = new RewindHistory(10);
      for (let n = 1; n <= 6; n++) history.add(moment(n));
      const found = history.goBack(back, new ArrayBuffer(SIZE));
      expect(found).toMatchObject({ used: SIZE - (6 - back), ticks: (6 - back) * 500 });
      expect(contents(found)).toEqual(contents(moment(6 - back)));
      // and goes on from there
      history.add(moment(9));
      expect(contents(history.goBack(1, new ArrayBuffer(SIZE)))).toEqual(contents(moment(6 - back)));
    }
  });

  it("forgets the oldest, and hands buffers back", () => {
    const history = new RewindHistory(3);
    const first = moment(1);
    expect(history.add(first)).toBe(null);
    expect(history.add(moment(2))).toBe(first.buffer);
    for (let n = 3; n <= 9; n++) history.add(moment(n));
    expect(contents(history.goBack(99, new ArrayBuffer(SIZE)))).toEqual(contents(moment(6)));
  });
});

describe("the pictures", () => {
  /** Stripes of so many colors, which start at `first`. */
  const picture = (count, first = 0) => Uint32Array.from({ length: 128 * 128 }, (_, i) => 0xff000000 + (((i >> 5) % count) + first) * 7919);

  it("come back exactly, also with more than 16 colors", () => {
    const reel = new Reel();
    const drawn = [picture(1), picture(16, 3), picture(17), picture(32), picture(2, 30)];
    drawn.forEach((pixels, i) => reel.add(i * 33, pixels));
    drawn.forEach((pixels, i) => {
      const found = new Uint32Array(128 * 128);
      reel.read(i, found);
      expect(found).toEqual(pixels);
    });
    expect(reel.bytes).toBe(3 * 8192 + 2 * 16384);
  });

  it("are found by their time, and dropped at both ends", () => {
    const reel = new Reel();
    for (let i = 0; i < 10; i++) reel.add(i * 100, picture(3, i));
    expect([-5, 0, 99, 100, 450, 5000].map((time) => reel.find(time))).toEqual([0, 0, 0, 1, 4, 9]);
    reel.dropBefore(200);
    reel.dropAfter(600);
    expect(reel.pictures.map(({ time }) => time)).toEqual([200, 300, 400, 500, 600]);
    const found = new Uint32Array(128 * 128);
    reel.add(700, picture(3, 20));
    reel.read(0, found);
    expect(found).toEqual(picture(3, 2));
  });
});

describe("the tape", () => {
  it("fades in and out, and is lighter for fast forward", () => {
    const tape = new Tape({ calm: { matches: false } });
    const run = (from, to) => {
      for (let time = from; time <= to; time += 16) tape.step(time);
    };
    expect(tape.isOn).toBe(false);
    tape.play("rewind");
    run(0, 80);
    expect(tape.amount).toBeGreaterThan(0.3);
    expect(tape.amount).toBeLessThan(0.7);
    run(96, 400);
    expect(tape.amount).toBe(1);
    tape.play("fast");
    run(416, 800);
    expect(tape.amount).toBeCloseTo(0.4);
    tape.play(null);
    run(816, 1200);
    expect(tape.isOn).toBe(false);
  });

  it("is wound gently at first", () => {
    const speeds = [0, 200, 1000, 2000, 5000].map(windingSpeed);
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
    expect(speeds[1]).toBeLessThan(1);
    expect(speeds[4]).toBe(8);
  });
});

describe("rewinding a game", () => {
  let time, heap, pixels, game, workers, stopped, rewind, isStuck;

  /** The real history, with answers that come later like from a worker. */
  function createWorker() {
    const history = new RewindHistory(LIMIT);
    const worker = {
      terminate: vi.fn(),
      postMessage(data) {
        if (data.type === "start" || isStuck) return;
        const answer =
          data.type === "add"
            ? { type: "added", buffer: history.add(data.moment) }
            : { type: "moment", moment: history.goBack(data.count, data.buffer) };
        queueMicrotask(() => worker.onmessage({ data: answer }));
      },
    };
    workers.push(worker);
    return worker;
  }

  beforeEach(() => {
    time = 0;
    isStuck = false;
    workers = [];
    stopped = [];
    heap = new Uint8Array(9000);
    pixels = new Uint32Array(128 * 128);
    game = {
      slow: 0,
      ticks: 0,
      get memoryUsed() {
        return heap.length;
      },
      copyMemory(bytes) {
        time += game.slow;
        bytes.set(heap);
        bytes.fill(0, heap.length);
        return { used: heap.length, ticks: game.ticks };
      },
      get pixels() {
        return pixels;
      },
      showPixels: (write) => write(pixels),
      restore: (state) => (heap = state.heap.slice()),
    };
    rewind = new Rewind(game, { now: () => time, createWorker, onStop: (reason) => stopped.push(reason) });
  });

  const frame = () => new Uint32Array(heap.buffer, 0, 1);

  /** Plays at 60 frames per second. The game counts them, and shows the number. */
  async function play(seconds) {
    for (let i = 0; i < seconds * 60; i++) {
      time += 1000 / 60;
      game.ticks += 1000 / 60;
      frame()[0]++;
      pixels.fill(0xff000000 + (frame()[0] % 200));
      rewind.tick();
      await null;
    }
  }

  const goTo = async (time) => (await rewind.prepare(time))();

  it("goes back to a moment, and plays on from there", async () => {
    await play(5.1);
    const { length } = rewind;
    expect(length).toBeGreaterThanOrEqual(9);
    rewind.hold();
    const target = rewind.closest(rewind.time - 1600);
    expect(Math.abs(rewind.time - 1600 - target)).toBeLessThan(260);
    const [before, passed] = [frame()[0], rewind.time - target];
    // its picture is the one of the frame that the game goes on from
    rewind.show(target);
    const shown = pixels[0] - 0xff000000;
    await goTo(target);
    expect(frame()[0] % 200).toBe(shown);
    expect((before - frame()[0]) / 60).toBeCloseTo(passed / 1000, 1);
    expect(rewind.time).toBe(target);
    expect(rewind.reel.pictures.at(-1).time).toBe(target);
    const left = rewind.length;
    await play(1.1);
    expect(rewind.length).toBe(left + 2);
  });

  it("has 30 pictures per second, for 30 seconds", async () => {
    await play(45);
    expect(rewind.length).toBe(LIMIT + 1);
    const { pictures } = rewind.reel;
    expect(pictures.length).toBeGreaterThan(890);
    expect(pictures.length).toBeLessThan(965);
    expect(pictures[0].time).toBe(rewind.oldest);
    const gaps = pictures.slice(1).map(({ time }, i) => time - pictures[i].time);
    expect(Math.max(...gaps)).toBeLessThan(35);
    rewind.hold();
    expect(rewind.time - rewind.oldest).toBeGreaterThan(29000);
    await goTo(rewind.oldest);
    expect(rewind.length).toBe(1);
    expect(pictures).toHaveLength(1);
  });

  it("stays where it is close to the end, and for unknown times", async () => {
    await play(3.2);
    rewind.hold();
    expect(rewind.closest(rewind.time - 20)).toBe(rewind.time);
    const before = frame()[0];
    await goTo(rewind.time);
    await goTo(1234.5);
    expect(frame()[0]).toBe(before);
    await play(1);
    expect(rewind.length).toBeGreaterThan(6);
  });

  it("starts over when the game needs more memory", async () => {
    await play(3);
    heap = new Uint8Array(Math.ceil(bufferSize(9000) / 4) * 4 + 4);
    await play(0.6);
    expect(workers[0].terminate).toHaveBeenCalled();
    await play(2);
    expect(rewind.length).toBeGreaterThan(1);
    expect(stopped).toEqual([]);
  });

  it("does not count pauses", async () => {
    await play(2);
    time += 60000;
    await play(1);
    expect(rewind.time).toBeGreaterThan(2900);
    expect(rewind.time).toBeLessThan(3100);
  });

  it("stops where copying is slow", async () => {
    game.slow = 15;
    await play(15);
    expect(stopped).toEqual(["slow"]);
    expect(rewind.length).toBe(0);
  });

  it("stops where packing is slow", async () => {
    isStuck = true;
    await play(12);
    expect(stopped).toEqual(["slow"]);
  });

  it("does not mind single slow moments", async () => {
    await play(5);
    game.slow = 40;
    await play(3);
    game.slow = 0;
    await play(20);
    expect(stopped).toEqual([]);
  });

  it("makes fewer pictures where they are slow", async () => {
    Object.defineProperty(game, "pixels", { get: () => ((time += 6), pixels) });
    await play(4);
    const { pictures } = rewind.reel;
    expect(pictures.at(-1).time - pictures.at(-2).time).toBeGreaterThan(50);
  });

  it("can be closed while it goes back", async () => {
    await play(3);
    isStuck = true;
    const going = goTo(rewind.oldest);
    rewind.close();
    await going;
    expect(stopped).toEqual([]);
  });
});
