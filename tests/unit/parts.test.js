import { expect, it } from "vitest";
import { groupCarts } from "../../src/library/parts";

const cart = (id, refs = [], prefixes = []) => ({
  id,
  info: { usesLoad: refs.length + prefixes.length > 0, refs, prefixes },
});

it("does not group carts because of similar names", () => {
  const groups = groupCarts([cart("celeste.p8.png"), cart("celeste_2.p8.png")]);
  expect(groups).toHaveLength(2);
});

it("follows references, however deep", () => {
  const groups = groupCarts([
    cart("credits.p8.png"),
    cart("game.p8.png", ["level1.p8"]),
    cart("level1.p8.png", ["credits"]),
  ]);
  expect(groups).toEqual([
    { main: "game.p8.png", parts: ["level1.p8.png", "credits.p8.png"] },
  ]);
});

it("finds the start when carts load each other in a circle", () => {
  const groups = groupCarts([
    cart("exterra_stage-1.p8.png", ["#exterra-1"]),
    cart("exterra-0.p8.png", ["#exterra_stage-1"]),
  ]);
  expect(groups).toEqual([{ main: "exterra-0.p8.png", parts: ["exterra_stage-1.p8.png"] }]);
});

it("prefers a cart that sounds like the start", () => {
  const [group] = groupCarts([
    cart("ab.p8.png", ["ab_title.p8"]),
    cart("ab_title.p8.png", ["ab.p8"]),
  ]);
  expect(group.main).toBe("ab_title.p8.png");
});

it("finds numbered carts", () => {
  const [group] = groupCarts([
    cart("level_1.p8.png"),
    cart("level_2.p8.png"),
    cart("level_editor.p8.png"),
    cart("main.p8.png", [], ["level_"]),
  ]);
  expect(group).toEqual({ main: "main.p8.png", parts: ["level_1.p8.png", "level_2.p8.png"] });
});

it("looks for files relative to the cart", () => {
  const groups = groupCarts([
    cart("a/main.p8.png", ["data.p8", "sub/more.p8"]),
    cart("a/data.p8.png"),
    cart("a/sub/more.p8.png"),
    cart("b/data.p8.png"),
  ]);
  expect(groups).toContainEqual({
    main: "a/main.p8.png",
    parts: ["a/data.p8.png", "a/sub/more.p8.png"],
  });
  expect(groups).toContainEqual({ main: "b/data.p8.png", parts: [] });
});

it("also looks from the folder the game started in", () => {
  const groups = groupCarts([
    cart("main.p8.png", ["levels/one.p8"]),
    cart("levels/one.p8.png", ["end.p8"]),
    cart("end.p8.png"),
  ]);
  expect(groups).toEqual([{ main: "main.p8.png", parts: ["levels/one.p8.png", "end.p8.png"] }]);
});
