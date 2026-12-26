import { describe, expect, it } from "vitest";
import {
  importName,
  isCartFile,
  legacyName,
  matchesSearch,
  nameFromFile,
  numbered,
  pageName,
} from "../../src/library/names";

describe("nameFromFile", () => {
  it.each([
    ["celeste.p8.png", "Celeste"],
    ["celeste_classic_2-5.p8.png", "Celeste classic 2"],
    ["my_1st_game.p8.png", "My 1st game"],
    ["game.p8.png", "Game"],
    ["Folder/snekburd-8.p8.png", "Snekburd"],
    ["15133.p8.png", "15133"],
    ["_.p8.png", "_"],
  ])("%s -> %s", (file, name) => expect(nameFromFile(file)).toBe(name));
});

it("knows the names older versions made up", () => {
  expect(legacyName("my_1st_game.p8.png")).toBe("My 1st");
  expect(legacyName("game.p8.png")).toBe("");
});

describe("importName", () => {
  it.each([
    ["Celeste.P8.PNG", "", "celeste.p8.png"],
    ["level2.p8", "", "level2.p8.png"],
    ["snekburd-8.p8 (1).png", "", "snekburd-8.p8.png"],
    ["snekburd-8.p8.png.png", "", "snekburd-8.p8.png"],
    ["snekburd.png", "", "snekburd.p8.png"],
    ["15133.p8.png", "celeste", "15133.p8.png"],
    ["IMG_1234.PNG", "Low Mem Sky!", "low_mem_sky.p8.png"],
    ["image.png", "", "cart_abc123.p8.png"],
    ["A7F4C1D2-1111-2222-3333-444455556666.png", "", "cart_abc123.p8.png"],
    ["../../etc/x:y.p8.png", "", "x_y.p8.png"],
    ["PNG image.png", "Low Knight", "low_knight.p8.png"],
    ["PNG image 2.png", "", "cart_abc123.p8.png"],
    ["PNG\u00a0image (3).png", "", "cart_abc123.p8.png"],
    ["PNG-Bild.png", "", "cart_abc123.p8.png"],
    ["Image PNG 2.png", "", "cart_abc123.p8.png"],
    ["PNG画像.png", "", "cart_abc123.p8.png"],
    ["png_fighter.p8.png", "Fighter", "png_fighter.p8.png"],
  ])("%s (%s) -> %s", (file, title, name) => expect(importName(file, title, "abc123")).toBe(name));
});

it.each([
  ["https://wombart.itch.io/league-of-pico", "league-of-pico"],
  ["https://example.com/games/Snake/index.html", "snake"],
  ["https://example.com/", "example"],
  ["https://example.com/a%20b.js", "a_20b"],
])("names %s %s", (address, name) => expect(pageName(address)).toBe(name));

it("numbers a second cart", () => {
  expect(numbered("a/b.p8.png", 2)).toBe("a/b_2.p8.png");
  expect(numbered("b.p8", 3)).toBe("b_3.p8");
});

it("only lists cart files", () => {
  expect(isCartFile("a.p8.png")).toBe(true);
  expect(isCartFile("a.p8")).toBe(true);
  expect(isCartFile("a.png")).toBe(false);
  expect(isCartFile("._a.p8.png")).toBe(false);
});

describe("search", () => {
  const game = { id: "Racing/my_1st-game.p8.png", name: "Turbo", author: "Zoé", folder: "Racing" };
  it.each(["turbo", "1st game", "1ST_GAME", "zoe", "racing", "", "  "])("finds it by %j", (q) =>
    expect(matchesSearch(game, q)).toBe(true));
  it("does not find it by other text", () => expect(matchesSearch(game, "celeste")).toBe(false));
});
