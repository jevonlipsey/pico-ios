import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryStorage } from "../helpers/memoryStorage";
import { makeCart } from "../helpers/carts";

// the BBS is faked below bbs.js, so its own handling of answers is tested too
const mocks = vi.hoisted(() => ({ storage: {}, get: null, cache: new Map() }));
vi.mock("../../src/services/storage", () => ({ storage: mocks.storage, CARTS: "Carts", SAVES: "Saves" }));
vi.mock("../../src/services/request", () => ({ get: (...args) => mocks.get(...args) }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: {},
  Encoding: { UTF8: "utf8" },
  Filesystem: {
    async readFile({ path }) {
      if (!mocks.cache.has(path)) throw new Error("no file");
      return { data: mocks.cache.get(path) };
    },
    async writeFile({ path, data }) {
      mocks.cache.set(path, data);
    },
  },
}));

const { Library } = await import("../../src/library/library");
const { findUpdate, sharesData } = await import("../../src/library/updates");

const cart = (version, extra = "") => makeCart(`-- tiny\n-- by me\n${extra}\nx=${version}`);

/** What the BBS has: newest revision per thread, and the files. */
let site, asked, storage, isOffline;
const nfo = (lid, mid) => `lid:${lid || ""}\nmid:${mid}\ntitle:${lid ? "Tiny" : ""}\nauthor:me\n`;

beforeEach(() => {
  storage = createMemoryStorage();
  Object.keys(mocks.storage).forEach((k) => delete mocks.storage[k]);
  Object.assign(mocks.storage, storage);
  mocks.cache.clear();
  vi.stubGlobal("localStorage", { removeItem() {}, getItem: () => null, setItem() {} });
  site = { newest: { tiny: "tiny-5" }, carts: { "tiny-5": cart(5), "tiny-6": cart(6) } };
  asked = [];
  isOffline = false;
  mocks.get = async (url) => {
    asked.push(url);
    if (isOffline) throw new Error("offline");
    const lid = new URL(url).searchParams.get("lid");
    if (lid && url.includes("cpost_lister3")) {
      const own = Object.entries(site.newest).find(([, newest]) => newest === lid);
      if (site.newest[lid]) return nfo(site.newest[lid], lid);
      // an exact id is answered with itself
      return site.carts[lid] ? nfo(lid, own?.[0] ?? site.mids?.[lid]) : nfo("", lid);
    }
    const bytes = site.carts[url.split("/").pop().replace(".p8.png", "")];
    if (!bytes) throw new Error("HTTP 404");
    return bytes;
  };
});

async function withGame(id = "tiny-5") {
  const library = new Library();
  await library.init();
  await library.addFromBbs(id);
  return library;
}
const OLD = "tiny-5.p8.png";
const NEW = "tiny-6.p8.png";

describe("looking for an update", () => {
  it("says when the game is up to date", async () => {
    const library = await withGame();
    expect(await findUpdate(library, OLD)).toEqual({ status: "current" });
  });

  it("does not answer from the cache when offline", async () => {
    const library = await withGame();
    await findUpdate(library, OLD);
    isOffline = true;
    await expect(findUpdate(library, OLD)).rejects.toThrow("offline");
  });

  it("notices a game that is gone", async () => {
    const library = await withGame();
    delete site.newest.tiny;
    expect(await findUpdate(library, OLD)).toEqual({ status: "gone" });
  });

  it("adds the newer version next to the old one", async () => {
    const library = await withGame();
    await library.toggleFavorite(OLD);
    await library.markPlayed(OLD);
    site.newest.tiny = "tiny-6";

    const found = await findUpdate(library, OLD);
    expect(found).toMatchObject({ status: "newer", lid: "tiny-6", keepsData: false });
    expect(await library.addUpdate(OLD, found)).toBe(NEW);

    expect(library.find(NEW)).toMatchObject({ name: "Tiny", version: "", bbsId: "tiny-6", isFavorite: true, playCount: 0 });
    expect(library.find(OLD)).toMatchObject({ name: "Tiny", version: "version 5", isFavorite: true, playCount: 1 });
    expect(library.findBbs("tiny")).toBe(NEW);
    expect(await findUpdate(library, OLD)).toEqual({ status: "here", id: NEW });
    expect(await findUpdate(library, NEW)).toEqual({ status: "current" });

    await library.remove(NEW);
    expect(library.find(OLD).version).toBe("");
  });

  it("keeps the folder and the name the player gave", async () => {
    const library = new Library();
    await storage.writeBytes("Carts/Fun/tiny-5.p8.png", cart(5));
    await storage.writeText("library.json", JSON.stringify({ "Fun/tiny-5.p8.png": { bbsId: "tiny-5" } }));
    await library.init();
    await library.rename("Fun/tiny-5.p8.png", "Mine");
    site.newest.tiny = "tiny-6";

    const id = await library.addUpdate("Fun/tiny-5.p8.png", await findUpdate(library, "Fun/tiny-5.p8.png"));
    expect(id).toBe("Fun/tiny-6.p8.png");
    expect(library.find(id)).toMatchObject({ folder: "Fun", name: "Tiny" });
    expect(library.find("Fun/tiny-5.p8.png").name).toBe("Mine");
  });

  it("does not overwrite another cart with that file name", async () => {
    const library = await withGame();
    site.newest.tiny = "tiny-6";
    const found = await findUpdate(library, OLD);
    const other = makeCart("y=1");
    await storage.writeBytes(`Carts/${NEW}`, other);
    const id = await library.addUpdate(OLD, found);
    expect(id).toBe("tiny-6_2.p8.png");
    expect(await library.readBytes(NEW)).toEqual(other);
  });

  it("shares the parts of the old version without touching other games", async () => {
    const library = await withGame();
    await library.import([{ name: "part.p8.png", bytes: cart("part") }]);
    library.metadata[OLD].subCarts = ["part.p8.png"];
    library.metadata["other.p8.png"] = { subCarts: ["part.p8.png"] };
    site.newest.tiny = "tiny-6";
    site.carts["tiny-6"] = cart(6, 'load("part.p8")');

    await library.addUpdate(OLD, await findUpdate(library, OLD));
    expect(library.partsOf(NEW)).toEqual(["part.p8.png"]);
    expect(library.partsOf(OLD)).toEqual(["part.p8.png"]);
    expect(library.partsOf("other.p8.png")).toEqual(["part.p8.png"]);
    await library.remove(OLD);
    expect(library.files.has("part.p8.png")).toBe(true);
  });

  it("finds newer numbers of the oldest carts through their thread", async () => {
    site = { newest: { 11722: "15000" }, mids: { 15000: "11722", 15133: "11722" }, carts: {} };
    site.carts = { 15000: cart(1), 15133: cart(2) };
    const library = await withGame("15000");
    site.newest[11722] = "15133";

    const found = await findUpdate(library, "15000.p8.png");
    expect(found).toMatchObject({ status: "newer", lid: "15133" });
    await library.addUpdate("15000.p8.png", found);
    expect(library.find("15000.p8.png").version).toBe("old version");
    expect(library.find("15133.p8.png").version).toBe("");
    asked = [];
    expect(await findUpdate(library, "15133.p8.png")).toEqual({ status: "current" });
    expect(asked).toHaveLength(1);
  });
});

describe("what games save themselves", () => {
  const using = (name) => cart(1, `cartdata("${name}")`);

  it("carries over when both versions use the same name for it", () => {
    expect(sharesData(using("me_tiny"), using("me_tiny"))).toBe(true);
  });

  it("does not when the name changed or there is none", () => {
    expect(sharesData(using("me_tiny"), using("me_tiny_2"))).toBe(false);
    expect(sharesData(cart(1), cart(2))).toBe(false);
  });
});
