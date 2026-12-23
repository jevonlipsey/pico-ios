import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryStorage } from "../helpers/memoryStorage";
import { makeCart } from "../helpers/carts";
import { gzip } from "../../src/utils/gzip";

const mocks = vi.hoisted(() => ({ storage: {} }));
vi.mock("../../src/services/storage", () => ({
  storage: mocks.storage,
  CARTS: "Carts",
  SAVES: "Saves",
  CARTDATA: "Saves/cartdata",
}));

let states, backup, library, encodeState;
beforeEach(async () => {
  Object.keys(mocks.storage).forEach((k) => delete mocks.storage[k]);
  Object.assign(mocks.storage, createMemoryStorage());
  vi.stubGlobal("localStorage", { removeItem() {}, getItem: () => null, setItem() {} });
  vi.spyOn(console, "error").mockImplementation(() => {});
  // like after starting the app again
  vi.resetModules();
  ({ states } = await import("../../src/saves/states"));
  ({ encodeState } = await import("../../src/saves/stateFile"));
  ({ backup } = await import("../../src/services/backup"));
  ({ library } = await import("../../src/library/library"));
});

const heap = (value) => new Uint8Array(5000).fill(value);
const snapshot = (value) => ({ heap: heap(value), ticks: value, screenshot: `data:${value}` });
const names = () => [...mocks.storage.files.keys()].filter((path) => path.startsWith("Saves/")).sort();

describe("save states", () => {
  it("come back as they were", async () => {
    const { file, slot } = await states.save("a.p8.png", snapshot(7));
    expect(slot).toBe(1);
    expect(await states.load(file)).toMatchObject({ heap: heap(7), ticks: 7, cart: "a.p8.png" });
    expect(await states.screenshot(file)).toBe("data:7");
  });

  it("of versions before 2.0 still load", async () => {
    await mocks.storage.writeBytes("Saves/a_manual_1.state", await gzip(heap(3)));
    expect((await states.load("a_manual_1.state")).heap).toEqual(heap(3));
    expect(await states.screenshot("a_manual_1.state")).toBe(null);
    expect((await states.save("a.p8.png", snapshot(1))).slot).toBe(2);
  });

  it("get their own slots when saved at the same time", async () => {
    const saved = await Promise.all([1, 2, 3].map((n) => states.save("a.p8.png", snapshot(n))));
    expect(saved.map((s) => s.slot)).toEqual([1, 2, 3]);
    await Promise.all([4, 5].map((n) => states.save("a.p8.png", snapshot(n), { auto: true })));
    expect((await states.load("a_auto.state")).ticks).toBe(5);
    expect(names()).toHaveLength(4);
  });

  it("can be loaded right after leaving a game", async () => {
    await states.save("a.p8.png", snapshot(1), { auto: true });
    states.save("a.p8.png", snapshot(2), { auto: true });
    expect(await states.of("a.p8.png")).toHaveLength(1);
    states.save("a.p8.png", snapshot(3), { auto: true });
    expect((await states.load("a_auto.state")).ticks).toBe(3);
  });

  it("are not overwritten when the folder cannot be read", async () => {
    await states.save("a.p8.png", snapshot(1));
    mocks.storage.listStrict = () => Promise.reject(new Error("locked"));
    await expect(states.save("a.p8.png", snapshot(2))).rejects.toThrow("locked");
    expect((await states.load("a_manual_1.state")).ticks).toBe(1);
  });

  it("survive a full disk", async () => {
    await states.save("a.p8.png", snapshot(1), { auto: true });
    const { writeBytes } = mocks.storage;
    mocks.storage.writeBytes = () => Promise.reject(new Error("full"));
    await expect(states.save("a.p8.png", snapshot(2), { auto: true })).rejects.toThrow("full");
    mocks.storage.writeBytes = writeBytes;
    expect((await states.load("a_auto.state")).ticks).toBe(1);
    await states.save("a.p8.png", snapshot(3), { auto: true });
    expect((await states.load("a_auto.state")).ticks).toBe(3);
  });

  it("are recovered if the app was closed while saving", async () => {
    const complete = await encodeState(snapshot(9));
    // closed between removing the old one and renaming the new one
    await mocks.storage.writeBytes("Saves/.a_auto.state.tmp", complete);
    // closed while writing
    await mocks.storage.writeBytes("Saves/.b_auto.state.tmp", complete.slice(0, complete.length / 2));
    await mocks.storage.writeBytes("Saves/.c_auto.state.tmp", complete.slice(0, 50));
    await mocks.storage.writeBytes("Saves/c_auto.state", await encodeState(snapshot(1)));

    expect((await states.all()).map((s) => s.file).sort()).toEqual(["a_auto.state", "c_auto.state"]);
    expect((await states.load("a_auto.state")).ticks).toBe(9);
    expect((await states.load("c_auto.state")).ticks).toBe(1);
    expect(names()).toEqual(["Saves/a_auto.state", "Saves/c_auto.state"]);
  });
});

describe("a backup", () => {
  async function pack() {
    const pieces = [];
    await backup.create(async (bytes) => void pieces.push(bytes));
    return { pieces, bytes: new Uint8Array(await new Blob(pieces).arrayBuffer()) };
  }

  it("brings everything back on another device", async () => {
    await library.import([{ name: "a.p8.png", bytes: makeCart("x=1") }]);
    await library.rename("a.p8.png", "My game");
    await states.save("a.p8.png", snapshot(4));
    await mocks.storage.writeBytes("Saves/cartdata/a.p8d.txt", new Uint8Array([1, 2]));
    const { bytes } = await pack();
    expect(backup.isBackup(bytes)).toBe(true);

    mocks.storage.files.clear();
    library.files.clear();
    library.metadata = {};
    expect(await backup.restore(bytes)).toEqual({ carts: 1, saves: 2 });
    expect(library.find("a.p8.png").name).toBe("My game");
    expect((await states.load("a_manual_1.state")).ticks).toBe(4);
    // and once more changes nothing
    expect(await backup.restore(bytes)).toEqual({ carts: 0, saves: 0 });
  });

  it("is written in pieces when it is big", async () => {
    await library.init();
    const big = (n) => Uint8Array.from({ length: 1_500_000 }, (_, i) => (i * n) % 251);
    for (const n of [1, 2, 3, 4]) await mocks.storage.writeBytes(`Saves/g${n}_auto.state`, big(n));
    const { pieces, bytes } = await pack();
    expect(pieces.length).toBeGreaterThan(1);
    expect(Math.max(...pieces.map((p) => p.length))).toBeLessThan(4_000_000);
    mocks.storage.files.clear();
    expect((await backup.restore(bytes)).saves).toBe(4);
    expect(mocks.storage.files.get("Saves/g3_auto.state").data).toEqual(big(3));
  });
});

describe("the library", () => {
  it("keeps games of a folder that cannot be read right now", async () => {
    await library.import([{ name: "a.p8.png", bytes: makeCart("x=1") }]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { listStrict } = mocks.storage;
    mocks.storage.listStrict = () => Promise.reject(new Error("locked"));
    expect(await library.scan()).toBe(1);
    mocks.storage.listStrict = listStrict;
    mocks.storage.files.delete("Carts/a.p8.png");
    expect(await library.scan()).toBe(0);
  });
});
