import { expect, it } from "vitest";
import { nextIn } from "../../src/input/spatial";

const box = (left, top, width = 100, height = 100) => ({
  left, top, right: left + width, bottom: top + height,
});
// a wide search field, a small button, then a grid of three columns
const items = {
  search: box(0, 0, 220, 40), sort: box(240, 0, 100, 40),
  a: box(0, 80), b: box(120, 80), c: box(240, 80),
  d: box(0, 200), e: box(120, 200),
};
const go = (from, direction) => {
  const names = Object.keys(items).filter((n) => n !== from);
  return names[nextIn(items[from], names.map((n) => items[n]), `nav-${direction}`)];
};

it.each([
  ["a", "right", "b"], ["b", "left", "a"], ["a", "left", undefined], ["c", "right", undefined],
  ["a", "down", "d"], ["b", "down", "e"], ["c", "down", "e"], ["e", "down", undefined],
  ["c", "up", "sort"], ["a", "up", "search"], ["b", "up", "search"], ["d", "up", "a"],
  ["search", "right", "sort"], ["sort", "down", "c"],
])("%s %s -> %s", (from, direction, to) => expect(go(from, direction)).toBe(to));
