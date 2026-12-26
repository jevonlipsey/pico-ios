import { describe, expect, it } from "vitest";
import { STARTERS } from "../../src/library/starters";
import { isBbsId } from "../../src/services/bbs";
import { parseLink } from "../../src/services/deepLinks";
import { shouldAsk } from "../../src/services/review";
import { recentGames } from "../../src/services/shortcuts";

describe("asking for a rating", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = 1000 * DAY;
  const good = { sessions: 5, length: 5 * 60 * 1000, version: "2.0.1", now, asked: null };
  const asked = (version, days, sessions) => ({ version, time: now - days * DAY, sessions });

  it.each([
    ["the first game", { sessions: 1 }, false],
    ["the second game", { sessions: 2 }, true],
    ["a short look", { length: 30_000 }, false],
    ["people who played a lot before this version", { sessions: 300 }, true],
    ["a small update", { asked: asked("2.0.0", 60, 1), sessions: 30 }, false],
    ["a new version", { asked: asked("2.0.0", 60, 4), version: "2.1.0" }, true],
    ["a new version right after asking", { asked: asked("2.0.0", 10, 4), version: "2.1.0" }, false],
    ["playing a lot", { asked: asked("2.0.0", 100, 5), sessions: 25 }, true],
    ["playing a lot in a short time", { asked: asked("2.0.0", 20, 5), sessions: 80 }, false],
  ])("%s", (_, change, wanted) => expect(shouldAsk({ ...good, ...change })).toBe(wanted));
});

it("offers the last three games on the home screen", () => {
  const game = (id, lastPlayed) => ({ id, name: id.toUpperCase(), lastPlayed });
  const items = recentGames([game("a.p8", 1), game("b & c.p8", 9), game("never.p8", 0), game("d.p8", 5), game("e.p8", 3)]);
  expect(items.map((i) => i.title)).toEqual(["B & C.P8", "D.P8", "E.P8"]);
  expect(parseLink(items[0].url)).toEqual({ cart: "b & c.p8", resume: true });
});

it("tells the widget which cart has a cover", () => {
  const items = recentGames([
    { id: "a.p8.png", name: "A", cover: "capacitor://a", mtime: 5, lastPlayed: 2 },
    { id: "b.p8", name: "B", cover: null, mtime: 6, lastPlayed: 1 },
  ]);
  expect(items.map((i) => [i.cart, i.changed])).toEqual([["a.p8.png", 5], [null, 6]]);
});

it("starter games are complete", () => {
  for (const game of STARTERS) {
    expect(isBbsId(game.id) && /-\d+$/.test(game.id)).toBe(true);
    expect(game.name && game.author && game.cover).toBeTruthy();
  }
});
