import { expect, it } from "vitest";
import { linkTo, pageOf, parseLink } from "../../src/services/deepLinks";
import { isKnownSite, webAddress } from "../../src/services/webAddress";

it.each([
  ["pocket8://play?id=celeste_classic_2-5", { bbsId: "celeste_classic_2-5" }],
  ["pocket8://play?id=Snekburd-8.p8.png", { bbsId: "snekburd-8" }],
  ["pocket8:///play?id=15133", { bbsId: "15133" }],
  ["pocket8://play/?id=%23snekburd", { bbsId: "snekburd" }],
  ["pocket8://play?id=../../etc/passwd", null],
  ["pocket8://play?id=a%22);alert(1)", null],
  ["pocket8://play?cart=Jam/my%20game.p8.png", { cart: "Jam/my game.p8.png" }],
  ["pocket8://play?cart=a.p8.png&continue=1", { cart: "a.p8.png", resume: true }],
  ["pocket8://play?cart=../library.json&continue=1", null],
  ["pocket8://play?cart=../library.json", null],
  ["pocket8://play?cart=../x.p8.png", null],
  ["pocket8://", null],
  ["file:///private/var/a.p8.png", { file: "file:///private/var/a.p8.png" }],
  ["https://www.lexaloffle.com/bbs/?pid=snekburd-8&tid=1", { bbsId: "snekburd-8" }],
  ["https://carts.lexaloffle.com/snekburd-8.p8.png", { bbsId: "snekburd-8" }],
  ["https://evil-lexaloffle.com/bbs/?pid=snekburd-8", { web: "https://evil-lexaloffle.com/bbs/?pid=snekburd-8" }],
  // numbers of threads and posts are not cart ids, the page has to be read
  ["https://www.lexaloffle.com/bbs/?tid=31736", { web: "https://www.lexaloffle.com/bbs/?tid=31736" }],
  ["http://lexaloffle.com/bbs/?pid=138994#p", { web: "https://www.lexaloffle.com/bbs/?pid=138994" }],
  ["https://www.lexaloffle.com/bbs/cposts/5/55617.p8.png", { bbsId: "55617" }],
  ["https://www.lexaloffle.com/bbs/?cat=7", null],
  ["https://wombart.itch.io/league-of-pico/?ac=x#top", { web: "https://wombart.itch.io/league-of-pico" }],
  ["https://a.itch.io/b?secret=xyz", { web: "https://a.itch.io/b?secret=xyz" }],
  ["pocket8://play?url=https%3A%2F%2Fwombart.itch.io%2Fleague-of-pico", { web: "https://wombart.itch.io/league-of-pico" }],
  ["pocket8://play?url=https%3A%2F%2Fwww.lexaloffle.com%2Fbbs%2F%3Fpid%3Dsnek-8", { bbsId: "snek-8" }],
  ["pocket8://play?url=file%3A%2F%2F%2Fetc%2Fpasswd", null],
  ["pocket8://play?url=pocket8%3A%2F%2Fplay%3Fid%3Da", null],
  ["pocket8://play?url=http%3A%2F%2Fexample.com%2Fgame", null],
  ["http://example.com/game", null],
  ["nonsense", null],
])("%s", (link, wanted) => expect(parseLink(link)).toEqual(wanted));

it("makes links that lead back to the game", () => {
  expect(parseLink(linkTo({ id: "snek-8.p8.png", bbsId: "snek-8" }))).toEqual({ bbsId: "snek-8" });
  expect(parseLink(linkTo({ id: "Jam/a & b.p8.png" }))).toEqual({ cart: "Jam/a & b.p8.png" });
});

it.each([
  "https://localhost/x",
  "https://foo.localhost/x",
  "https://127.0.0.1/x",
  "https://2130706433/x",
  "https://0x7f.1/x",
  "https://192.168.1.1./x",
  "https://[::1]/x",
  "https://router/x",
  "https://nas.local/x",
  "https://db.internal./x",
  "https://example.com:8443/x",
  "https://me@example.com/x",
])("refuses %s", (address) => {
  expect(webAddress(address)).toBeNull();
  expect(parseLink(`pocket8://play?url=${encodeURIComponent(address)}`)).toBeNull();
});

it("knows which sites need no question", () => {
  expect(isKnownSite("https://wombart.itch.io/league-of-pico")).toBe(true);
  expect(isKnownSite("https://evilitch.io.example.com/a")).toBe(false);
});

it("leads web games back to their page", () => {
  const game = { id: "league-of-pico.p8.png", source: "https://wombart.itch.io/league-of-pico" };
  expect(parseLink(linkTo(game))).toEqual({ web: game.source });
  expect(pageOf(game)).toBe(game.source);
  expect(pageOf({ id: "a.p8.png", bbsId: "snek-8" })).toBe("https://www.lexaloffle.com/bbs/?pid=snek-8");
  expect(pageOf({ id: "a.p8.png", source: "javascript:alert(1)" })).toBeNull();
  expect(pageOf({ id: "a.p8.png" })).toBeNull();
});
