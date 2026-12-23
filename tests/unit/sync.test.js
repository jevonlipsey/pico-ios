import { beforeEach, describe, expect, it, vi } from "vitest";
import { Sync } from "../../src/sync/Sync";
import { createMemoryStorage } from "../helpers/memoryStorage";

const text = (value) => new TextEncoder().encode(value);
const read = (place, path) => {
  const file = place.files.get(path);
  return file && new TextDecoder().decode(file.data);
};

let folder;
beforeEach(() => {
  folder = createMemoryStorage();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

function createDevice(name) {
  const local = createMemoryStorage();
  let memory = "{}";
  const device = {
    local,
    metadata: {},
    put: (path, value) => local.writeBytes(path, text(value)),
    read: (path) => read(local, path),
    paths: () => [...local.files.keys()].sort(),
    sync: (options) =>
      new Sync({
        local,
        remote: folder,
        record: { load: () => JSON.parse(memory), save: (data) => (memory = JSON.stringify(data)) },
        device: name,
        library: { read: () => device.metadata, merge: (data) => Object.assign(device.metadata, data) },
        ...options,
      }).run(),
  };
  return device;
}

describe("syncing two devices", () => {
  let a, b;
  beforeEach(async () => {
    a = createDevice("a");
    b = createDevice("b");
    await a.put("Carts/one.p8.png", "cart one");
    await a.put("Carts/puzzle/two.p8", "cart two");
    await a.put("Saves/one_manual_1.state", "state a");
    await a.put("Saves/cartdata/one.p8d.txt", "score 1");
    await a.put("Saves/notes.txt", "not ours");
    await a.sync();
    await b.sync();
  });

  it("copies everything once", async () => {
    expect(b.paths()).toEqual([
      "Carts/one.p8.png",
      "Carts/puzzle/two.p8",
      "Saves/cartdata/one.p8d.txt",
      "Saves/one_manual_1.state",
    ]);
    for (const device of [a, b, a]) {
      const { received, sent, removed, failed } = await device.sync();
      expect([received, sent, removed, failed]).toEqual([[], [], [], []]);
    }
  });

  it("carries changes both ways", async () => {
    await b.put("Saves/cartdata/one.p8d.txt", "score 2");
    await b.sync();
    await a.sync();
    expect(a.read("Saves/cartdata/one.p8d.txt")).toBe("score 2");
    await a.put("Saves/cartdata/one.p8d.txt", "score 3");
    await a.sync();
    await b.sync();
    expect(b.read("Saves/cartdata/one.p8d.txt")).toBe("score 3");
  });

  it("keeps both saves when a slot was used twice", async () => {
    await a.put("Saves/one_manual_2.state", "from a");
    await b.put("Saves/one_manual_2.state", "from b");
    for (const device of [a, b, a]) await device.sync();
    for (const device of [a, b]) {
      expect(device.read("Saves/one_manual_2.state")).toBe("from a");
      expect(device.read("Saves/one_manual_3.state")).toBe("from b");
    }
  });

  it("deletes everywhere, also when the slot is used again", async () => {
    await a.local.remove("Saves/one_manual_1.state");
    await a.sync();
    const { removed } = await b.sync();
    expect(removed).toEqual(["Saves/one_manual_1.state"]);
    await b.put("Saves/one_manual_1.state", "again");
    await b.sync();
    await a.sync();
    await b.sync();
    expect(a.read("Saves/one_manual_1.state")).toBe("again");
    expect(b.read("Saves/one_manual_1.state")).toBe("again");
  });

  it("keeps a file that was changed on one device and deleted on the other", async () => {
    await a.local.remove("Saves/one_manual_1.state");
    await b.put("Saves/one_manual_1.state", "newer");
    for (const device of [a, b, a]) await device.sync();
    expect(a.read("Saves/one_manual_1.state")).toBe("newer");
    expect(b.read("Saves/one_manual_1.state")).toBe("newer");
  });

  it("does not delete anything because the folder is empty", async () => {
    folder.files.clear();
    await b.sync();
    expect(b.paths()).toHaveLength(4);
    expect(folder.files.has("Carts/one.p8.png")).toBe(true);
  });

  it("changes nothing when a place cannot be listed", async () => {
    const list = () => Promise.reject(new Error("no access"));
    await expect(b.sync({ local: { ...b.local, list } })).rejects.toThrow("no access");
    await expect(b.sync({ remote: { ...folder, list } })).rejects.toThrow("no access");
    expect(folder.files.size).toBe(6);
    expect(b.paths()).toHaveLength(4);
  });

  it("does not take over half a file, and tries again", async () => {
    await a.put("Saves/one_auto.state", "complete");
    await a.sync();
    const readBytes = async (path) => (await folder.readBytes(path)).slice(0, 3);
    const { failed } = await b.sync({ remote: { ...folder, readBytes } });
    expect(failed).toEqual(["Saves/one_auto.state"]);
    expect(b.read("Saves/one_auto.state")).toBeUndefined();
    await b.sync();
    expect(b.read("Saves/one_auto.state")).toBe("complete");
  });

  it("stops when a game starts and goes on later", async () => {
    await a.put("Carts/three.p8", "3");
    await a.sync();
    expect((await b.sync({ shouldStop: () => true })).stopped).toBe(true);
    expect(b.read("Carts/three.p8")).toBeUndefined();
    await b.sync();
    expect(b.read("Carts/three.p8")).toBe("3");
  });

  it("shares names, but only of carts that are here", async () => {
    a.metadata = { "one.p8.png": { displayName: "Uno" }, "gone.p8": { displayName: "Gone" } };
    await a.sync();
    await b.sync();
    expect(b.metadata).toEqual({ "one.p8.png": { displayName: "Uno" } });
  });
});
