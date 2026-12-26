import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { TEST_CART } from "../../src/cart/testCart";
import { MIN_OPACITY, useSettingsStore } from "../../src/stores/settings";

describe("settings of a single game", () => {
  const fresh = () => {
    setActivePinia(createPinia());
    return useSettingsStore();
  };
  const kept = () => JSON.parse(localStorage.getItem("pico_game_settings"));
  beforeEach(() => {
    const values = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
    });
  });

  test("without its own, a game reads and writes the ones for all games", () => {
    const settings = fresh();
    const a = settings.forGame("a.p8");
    a.swapButtons = true;
    a.shader = "crt";
    expect([settings.swapButtons, settings.shader, a.swapButtons]).toEqual([true, "crt", true]);
    expect([a.isOwn("controls"), a.isOwn("screen"), kept()]).toEqual([false, false, null]);
  });

  test("its own changes stay with it, one page at a time, and are kept", () => {
    let settings = fresh();
    settings.buttonOpacity = 0.8;
    let a = settings.forGame("a.p8");
    a.setOwn("controls", true);
    expect(a.differs("controls")).toBe(false);
    a.swapButtons = true;
    a.useJoystick = false;
    a.controls = { portrait: { dpad: { x: 0.5 } }, landscape: {} };
    a.shader = "soft"; // the picture page is not its own
    expect(a.differs("controls")).toBe(true);

    settings = fresh();
    a = settings.forGame("a.p8");
    const b = settings.forGame("b.p8");
    expect([a.swapButtons, a.useJoystick, a.buttonOpacity, a.shader]).toEqual([true, false, 0.8, "soft"]);
    expect(a.controls.portrait).toEqual({ dpad: { x: 0.5 } });
    expect([b.swapButtons, b.useJoystick, b.controls.portrait]).toEqual([false, true, {}]);
    expect([settings.swapButtons, settings.useJoystick, settings.controls.portrait]).toEqual([false, true, {}]);
    // a later change for all games does not reach it
    settings.buttonOpacity = 1;
    expect([a.buttonOpacity, b.buttonOpacity]).toEqual([0.8, 1]);
  });

  test("turning it off goes back, and forgets the entry once both pages are off", () => {
    const settings = fresh();
    const a = settings.forGame("a.p8");
    a.setOwn("controls", true);
    a.setOwn("screen", true);
    a.swapButtons = true;
    a.shader = "crt";
    a.setOwn("controls", false);
    expect([a.swapButtons, a.shader, a.isOwn("screen")]).toEqual([false, "crt", true]);
    a.setOwn("screen", false);
    expect([a.shader, kept()]).toEqual(["off", {}]);
  });

  test("the test cart and no game never get an entry", () => {
    const settings = fresh();
    for (const id of [TEST_CART, ""]) {
      const game = settings.forGame(id);
      game.setOwn("controls", true);
      game.swapButtons = true;
      expect([game.canOwn, game.isOwn("controls"), settings.swapButtons, kept()]).toEqual([false, false, true, null]);
      settings.swapButtons = false;
      localStorage.setItem("pico_game_settings", "null");
    }
  });

  test("deleted games are forgotten", () => {
    const settings = fresh();
    settings.forGame("a.p8").setOwn("controls", true);
    settings.forGame("b.p8").setOwn("screen", true);
    settings.forgetGame("a.p8");
    expect(Object.keys(kept())).toEqual(["b.p8"]);
    settings.forgetGames();
    expect(kept()).toEqual({});
  });

  test("damaged and unknown values fall back to the ones for all games", () => {
    localStorage.setItem(
      "pico_game_settings",
      JSON.stringify({
        "a.p8": { swapButtons: "yes", useJoystick: false, buttonOpacity: 0, controls: [], shader: "neon", volume: 0 },
        "b.p8": null,
        "c.p8": 3,
      }),
    );
    const a = fresh().forGame("a.p8");
    expect([a.swapButtons, a.useJoystick, a.buttonOpacity, a.shader]).toEqual([false, false, MIN_OPACITY, "off"]);
    expect(a.controls).toEqual({ portrait: {}, landscape: {} });
    for (const text of ["{", "null", "[1]", '"text"']) {
      localStorage.setItem("pico_game_settings", text);
      expect(fresh().forGame("a.p8").useJoystick).toBe(true);
    }
  });
});
