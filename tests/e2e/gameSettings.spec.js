import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

// a gets its own settings, b keeps the ones for all games
const file = (name, lua) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(makeP8(lua)) });
const card = (page, name) => page.locator("[data-game]").filter({ hasText: name });
const own = (page) => page.getByRole("switch", { name: "Only for this game" });
const swap = (page) => page.getByRole("switch", { name: "Swap O and X" });

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  // the first gamepad
  await page.addInitScript(() => {
    window.pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    navigator.getGamepads = () => [window.pad];
  });
  await page.goto("/");
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

async function addGames(page, lua = "function _draw() cls(1) end") {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles([file("alpha.p8", lua), file("beta.p8", lua)]);
  await expect(page.locator("[data-game]")).toHaveCount(2);
}

const engine = (page, key) => page.evaluate((key) => document.querySelector("iframe")?.contentWindow[key], key);
const isPlaying = (page) =>
  expect
    .poll(() => page.evaluate(() => !!document.querySelector("iframe")?.contentWindow.P8?.running), { timeout: 15_000 })
    .toBe(true);

async function play(page, name) {
  await card(page, name).click();
  await isPlaying(page);
}

/** What the engine gets while the first button of the gamepad is held, 16 is O and 32 is X. */
async function pressA(page) {
  const press = (on) => page.evaluate((on) => (window.pad.buttons[0].pressed = on), on);
  await page.evaluate(() => window.dispatchEvent(new Event("gamepadconnected")));
  await press(true);
  let bits = 0;
  await expect.poll(async () => (bits = (await engine(page, "pico8_buttons"))[0])).not.toBe(0);
  await press(false);
  await expect.poll(async () => (await engine(page, "pico8_buttons"))[0]).toBe(0);
  return bits;
}

async function openPage(page, name) {
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name }).click();
}
async function closeSettings(page) {
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeHidden();
}
async function leave(page) {
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page.locator("[data-game]")).toHaveCount(2);
}

const stored = (page, key) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
const opacity = (page) => page.getByTestId("touch-controls").evaluate((el) => el.style.opacity);
const firstButton = (page) => page.locator('[data-control="upper"]').getAttribute("data-button");

test("controls of one game do not change another, survive a reload and can be given up", async ({ page }) => {
  await addGames(page);
  await play(page, "Alpha");
  expect(await pressA(page)).toBe(16);
  await openPage(page, /^Controls/);
  await own(page).click();
  await expect(own(page)).toBeChecked();
  await swap(page).click();
  await page.getByRole("slider", { name: "Button opacity" }).fill("0.6");
  await page.getByRole("button", { name: /Move controls/ }).click();
  const box = await page.locator('[data-edit="dpad"]').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 - 30, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Done" }).click();
  await closeSettings(page);

  expect(await pressA(page)).toBe(32);
  expect([await firstButton(page), await opacity(page)]).toEqual(["x", "0.6"]);
  expect(await stored(page, "pico_swap_buttons")).toBeNull();
  expect(await stored(page, "pico_controls")).toBeNull();

  await leave(page);
  await play(page, "Beta");
  expect(await pressA(page)).toBe(16);
  expect([await firstButton(page), await opacity(page)]).toEqual(["o", "1"]);

  await page.reload();
  await isPlaying(page);
  await leave(page);
  await play(page, "Alpha");
  expect(await pressA(page)).toBe(32);
  expect(Object.keys(Object.values(await stored(page, "pico_game_settings"))[0].controls.portrait)).toEqual(["dpad"]);

  // giving it up asks, because it differs
  await openPage(page, /^Controls/);
  await own(page).click();
  const question = page.getByRole("dialog", { name: "Use the settings of all games?" });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(own(page)).toBeChecked();
  await own(page).click();
  await question.getByRole("button", { name: "Use them" }).click();
  await expect(own(page)).not.toBeChecked();
  await expect(swap(page)).not.toBeChecked();
  // without a difference it does not
  await own(page).click();
  await own(page).click();
  await expect(question).toHaveCount(0);
  await expect(own(page)).not.toBeChecked();
  await closeSettings(page);
  expect(await pressA(page)).toBe(16);
  expect([await firstButton(page), await opacity(page)]).toEqual(["o", "1"]);
});

test("the picture can be different in one game, and goes with the game", async ({ page }) => {
  await addGames(page);
  await play(page, "Alpha");
  await openPage(page, /^Picture and sound/);
  await own(page).click();
  const fx = page.getByRole("button", { name: /Screen FX/ });
  await fx.click();
  await expect(fx).toContainText("Soft");
  await closeSettings(page);
  await expect(page.locator('[data-testid="stage"] + canvas')).toHaveCount(1);
  expect(await stored(page, "pico_shader")).toBeNull();
  await leave(page);
  await play(page, "Beta");
  await expect(page.locator('[data-testid="stage"] + canvas')).toHaveCount(0);
  await leave(page);

  // outside a game there is nothing to choose between
  await page.getByTestId("library").getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Controls/ }).click();
  await expect(swap(page)).toBeVisible();
  await expect(own(page)).toHaveCount(0);
  await expect(page.getByText("For all games")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await card(page, "Alpha").click({ button: "right" });
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete Alpha?" }).getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => stored(page, "pico_game_settings")).toEqual({});
});

test("a game that reads the mouse has its tap on the controls page too", async ({ page }) => {
  await addGames(page, "poke(0x5f2d,1)\nfunction _update() x=stat(34) end\nfunction _draw() cls(1) end");
  await play(page, "Alpha");
  await openPage(page, /^Controls/);
  const tap = page.getByRole("button", { name: /Tap on the picture/ });
  await expect(tap).toContainText("Left click");
  await tap.click();
  await expect(tap).toContainText("Right click");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Tap: right click" })).toBeVisible();
});
