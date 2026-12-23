import { beforeEach, describe, expect, it, vi } from "vitest";
import { zipSync } from "fflate";
import { createMemoryStorage } from "../helpers/memoryStorage";
import { makeCart, makeP8 } from "../helpers/carts";

const mocks = vi.hoisted(() => ({ storage: {}, bbs: { download: null, info: null } }));
vi.mock("../../src/services/storage", () => ({
  storage: mocks.storage,
  CARTS: "Carts",
  SAVES: "Saves",
}));
vi.mock("../../src/services/bbs", async (original) => ({ ...(await original()), bbs: mocks.bbs }));

const { Library } = await import("../../src/library/library");

let storage;
beforeEach(() => {
  storage = createMemoryStorage();
  Object.keys(mocks.storage).forEach((k) => delete mocks.storage[k]);
  Object.assign(mocks.storage, storage);
  vi.stubGlobal("localStorage", { removeItem() {}, getItem: () => null, setItem() {} });
});

const names = (library) => library.games().map((g) => g.id).sort();
const metadataOnDisk = () => JSON.parse(storage.files.get("library.json").data);

async function openLibrary() {
  const library = new Library();
  await library.init();
  return library;
}

describe("importing", () => {
  it("stores carts and reports bad files", async () => {
    const library = await openLibrary();
    const result = await library.import([
      { name: "Good.p8.png", bytes: makeCart("-- hello\n-- by me\nx=1") },
      { name: "text.p8", bytes: makeP8("print(1)") },
      { name: "holiday.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]) },
    ]);
    expect(result.added.sort()).toEqual(["good.p8.png", "text.p8.png"]);
    expect(result.errors).toEqual([
      { name: "holiday.png", message: expect.stringContaining("isn't a PICO-8 cart") },
    ]);
    expect(library.find("good.p8.png")).toMatchObject({ name: "Good", author: "me" });
  });

  it("notices carts that are already there", async () => {
    const library = await openLibrary();
    const file = { name: "a.p8.png", bytes: makeCart("x=1") };
    await library.import([file]);
    expect(await library.import([file])).toMatchObject({ added: [], known: ["a.p8.png"] });
  });

  it("imports a zip as one game", async () => {
    const zip = zipSync({
      "My Game/main.p8": makeP8('load("levels/one.p8")'),
      "My Game/levels/one.p8": makeP8('load("../main.p8")'),
      "My Game/readme.txt": new Uint8Array([1]),
      "__MACOSX/My Game/._main.p8": new Uint8Array([1]),
    });
    const library = await openLibrary();
    const result = await library.import([{ name: "game.zip", bytes: zip }]);
    expect(result).toEqual({ added: ["main.p8.png"], known: [], errors: [] });
    expect(library.find("main.p8.png").parts).toEqual(["levels/one.p8.png"]);
    expect(names(library)).toEqual(["main.p8.png"]);
  });

  it("says so when a zip has no carts", async () => {
    const library = await openLibrary();
    const zip = zipSync({ "readme.txt": new Uint8Array([1]) });
    const { errors } = await library.import([{ name: "docs.zip", bytes: zip }]);
    expect(errors[0].message).toMatch(/no .p8.png or .p8 carts/);
  });

  it("connects parts that arrive later", async () => {
    const library = await openLibrary();
    await library.import([{ name: "main.p8.png", bytes: makeCart('load("extra.p8")') }]);
    await library.import([{ name: "extra.p8.png", bytes: makeCart("x=1") }]);
    expect(names(library)).toEqual(["main.p8.png"]);
    expect(library.find("main.p8.png").parts).toEqual(["extra.p8.png"]);
  });
});

describe("older libraries", () => {
  it("repairs what older versions stored", async () => {
    await storage.writeBytes("Carts/my_1st_game.p8.png", makeCart("x=1"));
    await storage.writeBytes("Carts/celeste.p8.png", makeCart("x=1"));
    await storage.writeBytes("Carts/celeste_2.p8.png", makeCart("x=2"));
    await storage.writeText(
      "library.json",
      JSON.stringify({
        "my_1st_game.p8.png": { displayName: "My 1st", playCount: 0, lastPlayed: 0 },
        "My 1st": { playCount: 4, lastPlayed: 99 },
        "celeste.p8.png": { displayName: "Mine", isFavorite: true, subCarts: ["celeste_2.p8.png"] },
      }),
    );
    const library = await openLibrary();
    expect(library.find("my_1st_game.p8.png")).toMatchObject({
      name: "My 1st game",
      playCount: 4,
      lastPlayed: 99,
    });
    expect(names(library)).not.toContain("celeste_2.p8.png");
    await library.inspectNew();
    expect(names(library)).toContain("celeste_2.p8.png");
    expect(library.find("celeste.p8.png")).toMatchObject({ name: "Mine", isFavorite: true });
    expect(metadataOnDisk()).not.toHaveProperty("My 1st");
  });

  it("falls back to the backup when metadata is damaged", async () => {
    await storage.writeBytes("Carts/a.p8.png", makeCart("x=1"));
    await storage.writeText("library.json", '{"a.p8.png": {"isFav');
    await storage.writeText("library.json.bak", '{"a.p8.png": {"isFavorite": true}}');
    expect((await openLibrary()).find("a.p8.png").isFavorite).toBe(true);
  });
});

describe("scanning", () => {
  it("finds carts in folders and drops deleted ones", async () => {
    await storage.writeBytes("Carts/Jam/a.p8.png", makeCart("x=1"));
    await storage.writeBytes("Carts/a.p8.png", makeCart("x=2"));
    const library = await openLibrary();
    expect(names(library)).toEqual(["Jam/a.p8.png", "a.p8.png"]);
    expect(library.find("Jam/a.p8.png").folder).toBe("Jam");
    await storage.remove("Carts/a.p8.png");
    await library.scan();
    expect(names(library)).toEqual(["Jam/a.p8.png"]);
  });

  it("starts from the index without reading carts", async () => {
    await storage.writeBytes("Carts/a.p8.png", makeCart("-- a\n-- by zep"));
    await (await openLibrary()).inspectNew();
    const list = vi.spyOn(mocks.storage, "list");
    const library = await openLibrary();
    expect(list).not.toHaveBeenCalled();
    expect(library.find("a.p8.png").author).toBe("zep");
  });
});

describe("changing", () => {
  let library;
  beforeEach(async () => {
    library = await openLibrary();
    await library.import([
      { name: "one.p8.png", bytes: makeCart('load("shared.p8") load("own.p8")') },
      { name: "two.p8.png", bytes: makeCart('load("shared.p8")') },
      { name: "shared.p8.png", bytes: makeCart("x=1") },
      { name: "own.p8.png", bytes: makeCart("x=2") },
    ]);
  });

  it("keeps play data under the id", async () => {
    await library.rename("one.p8.png", " Uno ");
    await library.markPlayed("one.p8.png");
    await library.toggleFavorite("one.p8.png");
    expect(metadataOnDisk()["one.p8.png"]).toMatchObject({
      displayName: "Uno",
      playCount: 1,
      isFavorite: true,
    });
    expect((await openLibrary()).find("one.p8.png")).toMatchObject({ name: "Uno", playCount: 1 });
  });

  it("goes back to the original name when the new one is empty", async () => {
    await library.rename("one.p8.png", "Uno");
    await library.rename("one.p8.png", "  ");
    expect(library.find("one.p8.png").name).toBe("One");
  });

  it("deletes a game with its own parts only", async () => {
    expect(library.find("two.p8.png").parts).toEqual(["shared.p8.png"]);
    await library.remove("one.p8.png");
    expect([...library.files.keys()].sort()).toEqual(["shared.p8.png", "two.p8.png"]);
    expect(names(library)).toEqual(["two.p8.png"]);
  });
});

describe("BBS carts", () => {
  beforeEach(() => {
    mocks.bbs.info = vi.fn(async () => ({ lid: "snek-8", title: "Snekburd", author: "werxzy" }));
    mocks.bbs.download = vi.fn(async () => ({ id: "snek-8", bytes: makeCart("x=1") }));
  });

  it("downloads once and keeps title and author", async () => {
    const library = await openLibrary();
    expect(await library.addFromBbs("snek-8")).toBe("snek-8.p8.png");
    expect(library.find("snek-8.p8.png")).toMatchObject({
      name: "Snekburd",
      author: "werxzy",
      bbsId: "snek-8",
    });
    await library.addFromBbs("snek-8");
    expect(mocks.bbs.download).toHaveBeenCalledTimes(1);
  });

  it("replaces a damaged file", async () => {
    await storage.writeBytes("Carts/snek-8.p8.png", new Uint8Array([1, 2, 3]));
    const library = await openLibrary();
    await library.addFromBbs("snek-8");
    expect(await library.checkCart("snek-8.p8.png")).toBe(true);
  });

  it("refuses ids that are not ids", async () => {
    const library = await openLibrary();
    await expect(library.addFromBbs("../../x")).rejects.toThrow(/valid cart id/);
    expect(mocks.bbs.download).not.toHaveBeenCalled();
  });
});

describe("merging with another device", () => {
  it("takes the name and favorite that were changed last", async () => {
    const library = await openLibrary();
    const { added: [id] } = await library.import([{ name: "a.p8", bytes: makeP8("x=1") }]);
    await library.toggleFavorite(id);
    await library.markPlayed(id);
    const later = Date.now() + 1000;
    await library.mergeMetadata({ [id]: { isFavorite: false, displayName: "New", changed: later, playCount: 5 } });
    expect(library.find(id)).toMatchObject({ isFavorite: false, name: "New", playCount: 5 });
    await library.mergeMetadata({ [id]: { isFavorite: true, displayName: "Old", changed: 1 } });
    expect(library.find(id)).toMatchObject({ isFavorite: false, name: "New", playCount: 5 });
  });
});
