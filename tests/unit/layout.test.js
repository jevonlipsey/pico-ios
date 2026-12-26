import { describe, expect, it } from "vitest";
import { layoutFor, layoutName, placePicture } from "../../src/input/layout";

describe("arrangements by kind of screen", () => {
  it.each([
    ["iPhone", 430, 932, "portrait"],
    ["iPhone sideways", 932, 430, "landscape"],
    ["small iPhone", 375, 667, "portrait"],
    ["iPad", 820, 1180, "portrait-large"],
    ["iPad sideways", 1180, 820, "landscape-large"],
    ["a phone that is unfolded", 780, 980, "landscape-tall-large"],
    ["and turned", 980, 780, "landscape-large"],
  ])("%s", (_, width, height, name) => expect(layoutName(width, height)).toBe(name));

  it("a screen that has none yet starts with what older versions kept", () => {
    const old = { portrait: { dpad: { x: 0.2 } }, landscape: { dpad: { x: 0.1 } } };
    expect(layoutFor(old, "portrait-large")).toEqual({ dpad: { x: 0.2 } });
    expect(layoutFor(old, "landscape-tall-large")).toEqual({ dpad: { x: 0.1 } });
    // and once it does, also if that is empty after a reset
    expect(layoutFor({ ...old, "portrait-large": {} }, "portrait-large")).toEqual({});
    expect(layoutFor(undefined, "portrait")).toEqual({});
  });
});

describe("place of the picture", () => {
  const phone = { width: 430, height: 932 };
  const home = { x: 215, y: 274, side: 430 };

  it("is the square by itself", () => {
    const square = { x: 215, y: 274, width: 430, height: 430 };
    expect(placePicture(phone, home)).toEqual(square);
    for (const broken of [{}, { x: null, width: "a" }, { width: NaN }]) expect(placePicture(phone, home, broken)).toEqual(square);
  });

  it("goes where the player moved it, never off the screen", () => {
    expect(placePicture(phone, home, { y: 0.1 })).toMatchObject({ x: 215, y: 274 + 93.2 });
    expect(placePicture(phone, home, { y: 5 }).y).toBe(932 - 215);
    expect(placePicture(phone, home, { y: -5 }).y).toBe(215);
    expect(placePicture(phone, home, { x: 1, width: 0.5, height: 0.5 })).toMatchObject({ x: 430 - 107.5, width: 215, height: 215 });
  });

  it("can be stretched to the whole screen, and stays large enough to see", () => {
    expect(placePicture(phone, home, { width: 9, height: 9 })).toEqual({ x: 215, y: 466, width: 430, height: 932 });
    expect(placePicture(phone, home, { width: 0, height: 0.01 })).toMatchObject({ width: 172, height: 172 });
  });
});
