import { beforeEach, expect, it, vi } from "vitest";
import { hasNewCopiedLink } from "../../src/services/copiedLink";
import { parseLink } from "../../src/services/deepLinks";
import { viewerAddress } from "../../src/services/liveContainer";

beforeEach(() => {
  const items = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  });
});

it("wraps a page the way LiveContainer reads it", () => {
  const page = "https://www.lexaloffle.com/bbs/?cat=7#sub=2&mode=carts&ios_player=pocket8";
  const url = new URL(viewerAddress(page));
  expect(url.host).toBe("open-web-page");
  expect(atob(url.searchParams.get("url"))).toBe(page);
});

it("the bookmark for LiveContainer leads to the page", () => {
  const page = "https://wombart.itch.io/league-of-pico?a=1&b=2#top";
  const bookmark = `livecontainer://open-url?url=${encodeURIComponent(btoa(`pocket8://play?url=${encodeURIComponent(page)}`))}`;
  const link = atob(new URL(bookmark).searchParams.get("url"));
  expect(parseLink(link)).toEqual({ web: "https://wombart.itch.io/league-of-pico" });
});

it("offers every copied link once", async () => {
  const copied = (probable, change) => () => Promise.resolve({ probable, change });
  expect(await hasNewCopiedLink(copied(true, 4))).toBe(true);
  expect(await hasNewCopiedLink(copied(true, 4))).toBe(false);
  expect(await hasNewCopiedLink(copied(false, 5))).toBe(false);
  expect(await hasNewCopiedLink(copied(true, 6))).toBe(true);
  expect(await hasNewCopiedLink(() => Promise.reject(new Error("old app")))).toBe(false);
  expect(await hasNewCopiedLink(null)).toBe(false);
});
