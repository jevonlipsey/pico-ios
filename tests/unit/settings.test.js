import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { MIN_OPACITY, useSettingsStore } from "../../src/stores/settings";

describe("settings", () => {
  const fresh = () => {
    setActivePinia(createPinia());
    return useSettingsStore();
  };
  beforeEach(() => {
    const values = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
    });
  });

  test("volume and opacity start full, and are kept", () => {
    let settings = fresh();
    expect([settings.volume, settings.buttonOpacity, settings.tapButtons]).toEqual([1, 1, {}]);
    settings.volume = 0.3;
    settings.buttonOpacity = 0.7;
    settings.tapButtons = { "a.p8": 2 };
    settings = fresh();
    expect([settings.volume, settings.buttonOpacity, settings.tapButtons]).toEqual([0.3, 0.7, { "a.p8": 2 }]);
  });

  test("what is stored stays in range, so the controls can be found", () => {
    localStorage.setItem("pico_volume", "7");
    localStorage.setItem("pico_button_opacity", "0");
    const settings = fresh();
    expect([settings.volume, settings.buttonOpacity]).toEqual([1, MIN_OPACITY]);
  });
});
