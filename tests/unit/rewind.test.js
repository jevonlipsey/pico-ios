import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIMIT, Rewind } from "../../src/engine/Rewind";
import { RewindHistory, bufferSize } from "../../src/engine/rewindHistory";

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

describe("rewinding a game", () => {
  let time, heap, game, workers, stopped, rewind, isStuck;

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
    const context = { drawImage: vi.fn() };
    context.canvas = { getContext: () => context };
    vi.stubGlobal("document", { createElement: () => context.canvas });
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
      drawPicture: vi.fn(),
      restore: (state) => (heap = state.heap.slice()),
    };
    rewind = new Rewind(game, { now: () => time, createWorker, onStop: (reason) => stopped.push(reason) });
  });

  /** Plays at 60 frames per second. The game counts half seconds. */
  async function play(seconds) {
    for (let i = 0; i < seconds * 60; i++) {
      time += 1000 / 60;
      game.ticks += 1000 / 60;
      heap[0] = Math.floor(game.ticks / 500);
      rewind.tick();
      await null;
    }
  }

  it("goes back half a second at a time, and plays on from there", async () => {
    await play(5.1);
    const { length } = rewind;
    expect(length).toBeGreaterThanOrEqual(9);
    rewind.hold();
    expect(rewind.first).toBe(2);
    expect(rewind.seconds(4)).toBeGreaterThan(1.4);
    expect(rewind.seconds(4)).toBeLessThan(2.1);
    const before = heap[0];
    await rewind.goTo(4);
    expect(before - heap[0]).toBe(3);
    expect(rewind.length).toBe(length - 3);
    rewind.hold();
    expect(rewind.seconds(1)).toBe(0);
    await play(1.1);
    expect(rewind.length).toBeGreaterThan(length - 3);
  });

  it("keeps 30 seconds", async () => {
    await play(45);
    expect(rewind.length).toBe(LIMIT + 1);
    rewind.hold();
    expect(rewind.seconds(rewind.length)).toBeGreaterThan(29);
    const before = heap[0];
    await rewind.goTo(rewind.length);
    expect(before - heap[0]).toBeGreaterThanOrEqual(58);
    expect(rewind.length).toBe(1);
  });

  it("starts over when the game needs more memory", async () => {
    await play(3);
    heap = new Uint8Array(bufferSize(9000) + 1);
    await play(0.6);
    expect(workers[0].terminate).toHaveBeenCalled();
    await play(2);
    expect(rewind.length).toBeGreaterThan(1);
    expect(stopped).toEqual([]);
  });

  it("does not count time when the clock of the game jumps", async () => {
    await play(2);
    game.ticks += 1e6;
    await play(1);
    rewind.hold();
    expect(rewind.seconds(rewind.length)).toBeLessThan(3);
  });

  it("stops where copying is slow", async () => {
    game.slow = 15;
    await play(12);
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

  it("can be closed while it goes back", async () => {
    await play(3);
    isStuck = true;
    const going = rewind.goTo(3);
    rewind.close();
    await going;
    await rewind.goTo(1);
    expect(stopped).toEqual([]);
  });
});
