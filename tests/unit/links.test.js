import { beforeEach, describe, expect, it, vi } from "vitest";
import { zipSync } from "fflate";
import { createMemoryStorage } from "../helpers/memoryStorage";
import { makeCart, makeP8, makeRom } from "../helpers/carts";

const mocks = vi.hoisted(() => ({ storage: {}, fetchGame: null }));
vi.mock("../../src/services/storage", () => ({ storage: mocks.storage, CARTS: "Carts", SAVES: "Saves" }));
vi.mock("../../src/services/web", () => ({ fetchGame: (...args) => mocks.fetchGame(...args) }));

const { Library } = await import("../../src/library/library");

let storage;
beforeEach(() => {
  storage = createMemoryStorage();
  Object.keys(mocks.storage).forEach((k) => delete mocks.storage[k]);
  Object.assign(mocks.storage, storage);
  vi.stubGlobal("localStorage", { removeItem() {}, getItem: () => null, setItem() {} });
});

const open = async () => {
  const library = new Library();
  await library.init();
  return library;
};
const ids = (library) => [...library.files.keys()].sort();

const PAGE = "https://wombart.itch.io/league-of-pico";
const code = (name, extra = "") =>
  `-- ${name}\nfunction update_${name}()\n  position_${name} += speed_${name}\n  draw_${name}(position_${name})\nend\n${extra}`;
const dragged = (source) => ({ name: "PNG image.png", bytes: makeCart(source) });

describe("carts with the same file name", () => {
  it("keeps both of two games Safari gave the same name", async () => {
    const library = await open();
    const first = await library.import([dragged(code("first"))]);
    await library.rename(first.added[0], "Mine");
    const second = await library.import([dragged(code("second"))]);
    expect(first.added).toEqual(["first.p8.png"]);
    expect(second.added).toEqual(["second.p8.png"]);
    expect(library.find("first.p8.png").name).toBe("Mine");
  });

  it("gives another game its own name", async () => {
    const library = await open();
    await library.import([{ name: "game.p8.png", bytes: makeCart(code("one")) }]);
    await library.rename("game.p8.png", "One");
    const other = { name: "game.p8.png", bytes: makeCart(code("two")) };
    expect((await library.import([other])).added).toEqual(["game_2.p8.png"]);
    expect(library.find("game_2.p8.png").name).toBe("Game 2");
    expect(library.find("game.p8.png").name).toBe("One");
    expect(await library.import([other])).toMatchObject({ added: [], known: ["game_2.p8.png"] });
  });

  it("replaces an older version and keeps its name", async () => {
    const library = await open();
    await library.import([{ name: "game.p8.png", bytes: makeCart(code("one")) }]);
    await library.rename("game.p8.png", "One");
    const update = makeCart(code("one", "local fixed = true"));
    expect((await library.import([{ name: "game.p8.png", bytes: update }])).added).toEqual(["game.p8.png"]);
    expect(ids(library)).toEqual(["game.p8.png"]);
    expect(library.find("game.p8.png").name).toBe("One");
  });

  it("goes by title and author when the code was rewritten", async () => {
    const library = await open();
    await library.import([{ name: "g.p8.png", bytes: makeCart("-- game\n-- by me\nprint(1111111)") }]);
    await library.import([{ name: "g.p8.png", bytes: makeCart("-- game\n-- by me\nprint(2222222)\nprint(3)") }]);
    expect(ids(library)).toEqual(["g.p8.png"]);
  });

  it("keeps both of one selection", async () => {
    const library = await open();
    const { added } = await library.import([dragged(code("same")), dragged(code("other", "-- same"))]);
    expect(added).toHaveLength(2);
    const twice = await library.import([dragged("-- t\nprint(111111)"), dragged("-- t\nprint(222222)")]);
    expect(twice.added).toEqual(["t.p8.png", "t_2.p8.png"]);
  });

  it("moves a multicart game that collides into a folder, so its carts still load each other", async () => {
    const library = await open();
    const zip = (name) =>
      zipSync({
        "main.p8": makeP8(code(name, 'load("data.p8")')),
        "data.p8": makeP8(`${name}_data = 123456789`),
      });
    const first = await library.import([{ name: "a.zip", bytes: zip("alpha") }]);
    const second = await library.import([{ name: "b.zip", bytes: zip("beta") }]);
    expect(first.added).toEqual(["main.p8.png"]);
    expect(second.added).toEqual(["main_2/main.p8.png"]);
    expect(library.find("main_2/main.p8.png").parts).toEqual(["main_2/data.p8.png"]);
    expect(library.find("main.p8.png").parts).toEqual(["data.p8.png"]);
    expect((await library.import([{ name: "b.zip", bytes: zip("beta") }])).known).toEqual(["main_2/main.p8.png"]);
  });

  it("updates the parts of a multicart game with it", async () => {
    const library = await open();
    const zip = (data) =>
      zipSync({ "main.p8": makeP8(code("m", 'load("data.p8")')), "data.p8": makeP8(`values = ${data}`) });
    await library.import([{ name: "a.zip", bytes: zip(111111) }]);
    await library.import([{ name: "a.zip", bytes: zip(222222) }]);
    expect(ids(library)).toEqual(["data.p8.png", "main.p8.png"]);
  });

  it("keeps a meaningless name that another cart loads", async () => {
    const library = await open();
    await library.import([
      { name: "main.p8", bytes: makeP8('load("cart.p8")') },
      { name: "cart.p8", bytes: makeP8("x=1") },
    ]);
    expect(library.find("main.p8.png").parts).toEqual(["cart.p8.png"]);
  });

  it("does not give a new cart the name of one that was deleted in the Files app", async () => {
    const library = await open();
    await library.import([{ name: "game.p8.png", bytes: makeCart(code("one")) }]);
    await library.rename("game.p8.png", "One");
    await storage.remove("Carts/game.p8.png");
    await library.scan();
    await library.import([{ name: "game.p8.png", bytes: makeCart(code("two")) }]);
    expect(library.find("game.p8.png").name).toBe("Game");
  });
});

describe("games from the web", () => {
  const exported = (carts) => async () => ({ carts, title: "League of PICO", author: "Wombart" });
  const cart = (name, source) => ({ name, rom: makeRom(source) });

  it("stores one cart under the name of its page and does not fetch it twice", async () => {
    mocks.fetchGame = vi.fn(exported([cart("game.p8", code("lol"))]));
    const library = await open();
    expect(await library.addFromWeb(PAGE)).toBe("league-of-pico.p8.png");
    expect(library.find("league-of-pico.p8.png")).toMatchObject({
      name: "League of PICO",
      author: "Wombart",
      source: PAGE,
    });
    expect(await (await open()).addFromWeb(PAGE)).toBe("league-of-pico.p8.png");
    expect(mocks.fetchGame).toHaveBeenCalledTimes(1);
  });

  it("starts with the first cart of an export, also after a restart", async () => {
    // the code alone would pick "main"
    mocks.fetchGame = exported([
      cart("vr_intro.p8", 'load("vr_main.p8")'),
      cart("vr_main.p8", 'load("vr_intro.p8") load("vr_0.p8") load("vr_1.p8")'),
      cart("vr_0.p8", "x=1"),
      cart("vr_1.p8", "x=2"),
    ]);
    const library = await open();
    const id = await library.addFromWeb("https://freds72.itch.io/virtua-racing");
    expect(id).toBe("virtua-racing/vr_intro.p8.png");
    await library.scan();
    await library.inspectNew();
    const again = await open();
    expect(again.games().map((g) => g.id)).toEqual([id]);
    expect(again.find(id)).toMatchObject({ folder: "" });
    expect(again.find(id).parts).toHaveLength(3);
    // another cart for one of its parts does not move the start
    await again.import([{ name: "x.p8", bytes: makeP8('load("#vr_main")') }]);
    expect(again.find(id).parts).toHaveLength(3);
  });

  it("keeps carts that no code names, also without load", async () => {
    mocks.fetchGame = exported([cart("a.p8", "x=1"), cart("b.p8", "y=2")]);
    const library = await open();
    const id = await library.addFromWeb(PAGE);
    await library.inspectNew();
    expect(library.find(id).parts).toEqual(["league-of-pico/b.p8.png"]);
  });

  it("does not replace another game that has the name of the page", async () => {
    const library = await open();
    await library.import([{ name: "league-of-pico.p8", bytes: makeP8(code("mine")) }]);
    mocks.fetchGame = exported([cart("game.p8", code("theirs"))]);
    expect(await library.addFromWeb(PAGE)).toBe("league-of-pico_2.p8.png");
    expect(library.find("league-of-pico.p8.png").source).toBeNull();
  });

  it("puts a BBS page's cart in as a BBS cart", async () => {
    mocks.fetchGame = async () => ({ bbsId: "snek-8" });
    await storage.writeBytes("Carts/snek-8.p8.png", makeCart("x=1"));
    const library = await open();
    await library.scan();
    expect(await library.addFromWeb("https://www.lexaloffle.com/bbs/?tid=1")).toBe("snek-8.p8.png");
  });

  it("takes a cart file", async () => {
    mocks.fetchGame = async () => ({ files: [{ name: "tiny.p8", bytes: makeP8("x=1") }] });
    const library = await open();
    expect(await library.addFromWeb("https://example.com/tiny.p8")).toBe("tiny.p8.png");
    expect(library.find("tiny.p8.png").source).toBe("https://example.com/tiny.p8");
  });

  it("keeps the page when another device's metadata is merged", async () => {
    const library = await open();
    await library.import([{ name: "a.p8", bytes: makeP8("x=1") }]);
    await library.toggleFavorite("a.p8.png");
    await library.mergeMetadata({ "a.p8.png": { source: PAGE, title: "A" } });
    expect(library.find("a.p8.png")).toMatchObject({ source: PAGE, isFavorite: true });
    await library.mergeMetadata({ "a.p8.png": { playCount: 3 } });
    expect(library.find("a.p8.png").source).toBe(PAGE);
  });
});
