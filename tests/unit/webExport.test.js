import { describe, expect, it } from "vitest";
import { cartOfBbsPage, cartsInScript, framesOfPage, pageInfo, scriptsOfPage } from "../../src/cart/webExport";
import { toLabel } from "../../src/cart/picture";
import { makeScript } from "../helpers/carts";

const ITCH = "https://author.itch.io/a-game";

describe("export scripts", () => {
  const roms = [new Uint8Array(0x8000).fill(1), new Uint8Array(0x8000).fill(255)];

  it("gives the carts in order, with names as PICO-8 knows them", () => {
    const carts = cartsInScript(makeScript({ "Title.p8": roms[0], "lv_1.p8": roms[1] }));
    expect(carts.map((c) => c.name)).toEqual(["title.p8", "lv_1.p8"]);
    expect(carts.map((c) => c.rom)).toEqual(roms);
  });

  it("takes every kind of quote", () => {
    for (const quote of ["'", '"', "`"]) {
      expect(cartsInScript(makeScript({ "a.p8": roms[0] }, quote))[0].name).toBe("a.p8");
    }
  });

  it("gives nothing for other scripts and broken data", () => {
    expect(cartsInScript("console.log(1)")).toEqual([]);
    expect(cartsInScript("var _cartname=['a.p8']; var _cartdat=[1,2,3];")).toEqual([]);
    expect(cartsInScript(makeScript({ "a.p8": roms[0] }).replace("1,1,", "1,alert(1),"))).toEqual([]);
    expect(cartsInScript(makeScript({ "a.p8": roms[0] }).replace("1,1,", "1,999,"))).toEqual([]);
  });

  it("leaves no folders in names", () => {
    expect(cartsInScript(makeScript({ "../../.x.p8": roms[0] }))[0].name).toBe("x.p8");
  });
});

describe("pages", () => {
  it("finds the game script and not the helpers", () => {
    const html = `
      <script src="pico8gamepad.js"></script><script src="webcontroller.js"></script>
      <script async type="text/javascript" src="hollow.js"></script>
      <script defer src="https://static.itch.io/htmlgame.js"></script>
      <script>e.src = "index.js?v=2";</script>`;
    expect(scriptsOfPage(html, "https://html-classic.itch.zone/html/1/sub/index.html?v=1")).toEqual([
      "https://html-classic.itch.zone/html/1/sub/hollow.js",
      "https://html-classic.itch.zone/html/1/sub/index.js?v=2",
    ]);
  });

  it("finds the embedded game of an itch page, also when it waits for a click", () => {
    const plain = '<iframe src="https://html-classic.itch.zone/html/12/index.html?v=3"></iframe>';
    const escaped = '<div data-iframe="&lt;iframe src=&quot;https://html.itch.zone/html/9/my game/index.html&quot;&gt;">';
    expect(framesOfPage(plain, ITCH)).toEqual(["https://html-classic.itch.zone/html/12/index.html?v=3"]);
    expect(framesOfPage(escaped.replace(" game", "_game"), ITCH)).toEqual(["https://html.itch.zone/html/9/my_game/index.html"]);
    expect(framesOfPage('<iframe src="https://example.com/ad"></iframe>', ITCH)).toEqual([]);
  });

  it("takes https frames of other sites", () => {
    const html = '<iframe src="play/"></iframe><iframe src="http://x.example.com/"></iframe>';
    expect(framesOfPage(html, "https://example.com/game/")).toEqual(["https://example.com/game/play/"]);
  });

  it("reads title, author and picture", () => {
    const html = `<meta content="https://img.itch.zone/a.png" property="og:image"/>
      <title>Low Knight (Demake) by Jakub W</title><h1 class="game_title" itemprop="name">Low Knight &amp; co</h1>`;
    expect(pageInfo(html, ITCH)).toEqual({
      title: "Low Knight & co",
      author: "Jakub W",
      picture: "https://img.itch.zone/a.png",
    });
    expect(pageInfo("<title>Made by me</title>", "https://example.com/")).toEqual({
      title: "Made by me",
      author: "",
      picture: "",
    });
  });

  it("finds the first cart of a BBS page", () => {
    const link = (id) => `\n<a target="_parent" href="/bbs/cposts/xx/${id}.p8.png">Cart File</a>`;
    // the page's own scripts build such addresses, and have one in a comment
    const scripts = "url = `/bbs/cposts/`+num+`/`; //print_cart_code(url)";
    expect(cartOfBbsPage(scripts + link("untitled-3") + link("amidar-3") + link("reply-0"))).toBe("amidar-3");
    expect(cartOfBbsPage(link("55617"))).toBe("55617");
    expect(cartOfBbsPage(scripts)).toBeNull();
  });
});

it("turns a picture into PICO-8 colours", () => {
  const rgba = new Uint8ClampedArray(128 * 128 * 4);
  rgba.set([250, 5, 80, 255], 0);
  rgba.set([255, 108, 36, 255], 4);
  expect([...toLabel(rgba).subarray(0, 3)]).toEqual([8, 25, 0]);
});
