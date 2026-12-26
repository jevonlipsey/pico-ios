import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeRom, makeScript } from "../helpers/carts";

const pages = vi.hoisted(() => new Map());
vi.mock("../../src/services/request", () => {
  const getPage = vi.fn(async (url) => {
    if (!pages.has(url)) throw new Error("HTTP 404");
    const found = pages.get(url);
    return found.url ? found : { data: found, url };
  });
  return { getPage, get: async (url, type) => (await getPage(url, type)).data };
});

const { directAddress, fetchGame } = await import("../../src/services/web");
const { getPage } = await import("../../src/services/request");

const ITCH = "https://author.itch.io/a-game";
const FRAME = "https://html-classic.itch.zone/html/1/index.html";
const script = makeScript({ "game.p8": makeRom("x=1") });

beforeEach(() => {
  pages.clear();
  getPage.mockClear();
});

describe("fetching a game", () => {
  it("follows an itch page to its frame and script", async () => {
    pages.set(ITCH, `<title>A Game by me</title><iframe src="${FRAME}"></iframe>`);
    pages.set(FRAME, '<script src="htmlgame.js"></script><script src="index.js"></script>');
    pages.set("https://html-classic.itch.zone/html/1/index.js", script);
    const game = await fetchGame(ITCH);
    expect(game).toMatchObject({ title: "A Game", author: "me" });
    expect(game.carts.map((c) => c.name)).toEqual(["game.p8"]);
  });

  it("reads scripts from where a redirect led", async () => {
    pages.set("https://example.com/g", { data: '<script src="g.js"></script>', url: "https://example.com/g/" });
    pages.set("https://example.com/g/g.js", script);
    expect((await fetchGame("https://example.com/g")).carts).toHaveLength(1);
  });

  it("says when a page has no game", async () => {
    pages.set("https://example.com/", '<script src="app.js"></script>');
    pages.set("https://example.com/app.js", "alert(1)");
    await expect(fetchGame("https://example.com/")).rejects.toThrow(/no PICO-8 game/);
  });

  it("finds the cart of a BBS thread", async () => {
    pages.set(
      "https://www.lexaloffle.com/bbs/?tid=1",
      '<a href="/bbs/cposts/am/amidar-3.p8.png">Cart File</a>',
    );
    expect(await fetchGame("https://www.lexaloffle.com/bbs/?tid=1")).toEqual({ bbsId: "amidar-3" });
  });

  it("takes cart files, and GitHub ones from where their bytes are", async () => {
    const raw = "https://raw.githubusercontent.com/me/games/main/my%20game.p8";
    pages.set(raw, new Uint8Array([1]));
    const game = await fetchGame("https://github.com/me/games/blob/main/my%20game.p8");
    expect(game.files).toEqual([{ name: "my game.p8", bytes: new Uint8Array([1]) }]);
    expect(directAddress(new URL("https://github.com/me/games")).href).toBe("https://github.com/me/games");
  });

  it("asks nothing that points home, also after a redirect", async () => {
    await expect(fetchGame("https://127.0.0.1/a.p8")).rejects.toThrow(/can't be opened/);
    pages.set("https://example.com/", '<iframe src="https://localhost/"></iframe>');
    await expect(fetchGame("https://example.com/")).rejects.toThrow(/no PICO-8 game/);
    expect(getPage).toHaveBeenCalledTimes(1);
    pages.set("https://example.com/a.p8", { data: new Uint8Array(1), url: "https://192.168.0.1/a.p8" });
    await expect(fetchGame("https://example.com/a.p8")).rejects.toThrow(/can't be opened/);
  });
});
