import { expect, it } from "vitest";
import { linkTo, parseLink } from "../../src/services/deepLinks";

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
  ["https://evil-lexaloffle.com/bbs/?pid=snekburd-8", null],
  ["nonsense", null],
])("%s", (link, wanted) => expect(parseLink(link)).toEqual(wanted));

it("makes links that lead back to the game", () => {
  expect(parseLink(linkTo({ id: "snek-8.p8.png", bbsId: "snek-8" }))).toEqual({ bbsId: "snek-8" });
  expect(parseLink(linkTo({ id: "Jam/a & b.p8.png" }))).toEqual({ cart: "Jam/a & b.p8.png" });
});
