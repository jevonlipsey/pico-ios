import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/* Undo after loading a save state. */

// its frame count is visible from outside, so it says which moment it is at
const CART = {
  name: "count.p8",
  mimeType: "text/plain",
  buffer: Buffer.from(
    makeP8("n=0 function _update60() n+=1 poke(0x5f80,n&255) poke(0x5f81,n>>8) end function _draw() cls(n\\30%15+1) end"),
  ),
};

const engine = (page, work) =>
  page.evaluate((source) => {
    const frame = document.querySelector("iframe");
    return frame ? new Function("w", `return (${source})(w)`)(frame.contentWindow) : null;
  }, work.toString());
const isPlaying = (page) =>
  expect.poll(() => engine(page, (w) => !!w.P8?.running && !w.P8.paused).catch(() => false), { timeout: 15_000 }).toBe(true);
const count = (page) => engine(page, (w) => w.pico8_gpio[0] + w.pico8_gpio[1] * 256);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const undo = (page) => button(page, "Undo load");
const menu = async (page) => {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeVisible();
};

async function start(page) {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles([CART]);
  await page.locator("[data-game]").first().click();
  await isPlaying(page);
  await expect(page.getByTestId("loading")).toHaveCount(0);
}

/** Saves, then plays on. Returns about which frame was saved. */
async function saveAndPlayOn(page) {
  await expect.poll(() => count(page)).toBeGreaterThan(20);
  await menu(page);
  const saved = await count(page);
  await button(page, "Save state").click();
  await isPlaying(page);
  await expect.poll(() => count(page)).toBeGreaterThan(saved + 200);
  return saved;
}

async function loadSlot(page) {
  await button(page, "Load state").click();
  await page.locator("[data-save]").first().click();
}

/** The frame the game is at is this one, or shortly after it. */
async function isAt(page, moment) {
  await isPlaying(page);
  await expect.poll(() => count(page)).toBeGreaterThanOrEqual(moment);
  expect(await count(page)).toBeLessThan(moment + 90);
}

test("a load can be undone, once", async ({ page }) => {
  await start(page);
  const saved = await saveAndPlayOn(page);
  await menu(page);
  const before = await count(page);
  await expect(undo(page)).toHaveCount(0);
  await loadSlot(page);
  await expect(page.getByText("Loaded. Undo it in the menu")).toBeVisible();
  await isAt(page, saved);

  await menu(page);
  await expect(undo(page)).toBeVisible();
  // the list of saves has it too, and nothing was added to it
  await button(page, "Load state").click();
  await expect(page.locator("[data-save]")).toHaveCount(1);
  await undo(page).click();
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await isAt(page, before);

  await menu(page);
  await expect(undo(page)).toHaveCount(0);

  // from the main page, and gone after a reset
  await loadSlot(page);
  await isPlaying(page);
  await menu(page);
  await expect(undo(page)).toBeVisible();
  await button(page, "Reset").click();
  await isPlaying(page);
  await expect(page.getByTestId("loading")).toHaveCount(0);
  await menu(page);
  await expect(button(page, "Load state")).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
});

test("loading from the saved games in the settings can be undone too", async ({ page }) => {
  await start(page);
  const saved = await saveAndPlayOn(page);
  await menu(page);
  const before = await count(page);
  await button(page, "Settings").click();
  await page.getByRole("button", { name: /^Games and saves/ }).click();
  await page.getByRole("button", { name: /^Saved games/ }).click();
  await page.locator("[data-save]").first().click();
  await isAt(page, saved);
  await menu(page);
  await undo(page).click();
  await isAt(page, before);
});

test("a save that cannot be loaded leaves the game as it was", async ({ page }) => {
  await start(page);
  await saveAndPlayOn(page);
  await page.evaluate(async () => {
    const { storage, SAVES } = await import("/src/services/storage.js");
    const { encodeState } = await import("/src/saves/stateFile.js");
    // a readable file the engine will not take
    await storage.writeBytes(`${SAVES}/count_manual_1.state`, await encodeState({ heap: new Uint8Array(64) }));
  });
  await menu(page);
  const before = await count(page);
  await loadSlot(page);
  await expect(page.getByText("This save could not be loaded")).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
  await button(page, "Back").click();
  await expect(undo(page)).toHaveCount(0);
  await button(page, "Resume").click();
  await isAt(page, before);
});

test("a game started from a save has nothing to undo", async ({ page }) => {
  await start(page);
  await saveAndPlayOn(page);
  const address = new URL(page.url()).hash;
  await menu(page);
  await button(page, "Exit").click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.goto(`/${address}&state=count_manual_1.state`);
  await isPlaying(page);
  await expect(page.getByTestId("loading")).toHaveCount(0);
  await menu(page);
  await expect(button(page, "Load state")).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
});
