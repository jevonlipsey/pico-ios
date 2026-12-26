import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/* Going back in a running game. */

// its frame count is visible from outside, and the picture shows it too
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
const color = (page) =>
  engine(page, (w) => [...w.document.getElementById("canvas").getContext("2d").getImageData(64, 64, 1, 1).data].join());
const button = (page, name) => page.getByRole("button", { name, exact: true });
const label = (page) => page.getByTestId("rewinding");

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
const playTo = (page, n) => expect.poll(() => count(page), { timeout: 20_000 }).toBeGreaterThan(n);

/** It went back, and goes on. */
async function wentBack(page, from, atLeast) {
  await isPlaying(page);
  await expect.poll(() => count(page)).toBeLessThan(from - atLeast);
  await playTo(page, from - atLeast);
}

test("holding a key goes back until it is released", async ({ page }) => {
  await start(page);
  await playTo(page, 300);
  await page.keyboard.down("Backspace");
  await expect(label(page)).toBeVisible();
  const from = await count(page);
  const before = await color(page);
  await expect(label(page)).toHaveText(/<< [2-9]\.\d/);
  expect(await color(page)).not.toBe(before);
  // nothing happened to the game yet
  expect(await count(page)).toBe(from);
  await page.keyboard.up("Backspace");
  await expect(label(page)).toHaveCount(0);
  await wentBack(page, from, 90);

  // and once more, from there
  await page.keyboard.down("Backspace");
  await expect(label(page)).toHaveText(/<< [1-9]\.\d/);
  const again = await count(page);
  await page.keyboard.up("Backspace");
  await wentBack(page, again, 40);
});

test("holding the button on the screen goes back", async ({ page }) => {
  await start(page);
  await playTo(page, 240);
  const area = await page.getByTestId("touch-controls").boundingBox();
  const place = await page.locator("[data-control=rewind]").boundingBox();
  const at = [place.x + place.width / 2, place.y + place.height / 2];
  expect(place.y).toBeGreaterThan(area.y);
  await page.mouse.move(...at);
  await page.mouse.down();
  await expect(label(page)).toHaveText(/<< [1-9]\.\d/);
  const from = await count(page);
  await page.mouse.up();
  await expect(label(page)).toHaveCount(0);
  await wentBack(page, from, 40);
});

test("choosing a moment from the pause menu, with the keyboard", async ({ page }) => {
  await start(page);
  await playTo(page, 300);
  await page.keyboard.press("Escape");
  const from = await count(page);
  const before = await color(page);
  // time in the menu is not time in the game
  await page.waitForTimeout(1500);
  await button(page, "Rewind").click();
  const panel = page.getByTestId("rewind");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await expect(panel.getByText(/^(0\.\d|1\.0) seconds back$/)).toBeVisible();

  // cancelling changes nothing
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(panel.getByText(/^1\.\d seconds back$/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  expect(await count(page)).toBe(from);
  expect(await color(page)).toBe(before);

  await button(page, "Rewind").click();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  await expect(panel.getByText(/^[23]\.\d seconds back$/)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await wentBack(page, from, 90);
});

test("the slider reaches now and the oldest moment", async ({ page }) => {
  await start(page);
  await playTo(page, 200);
  await page.keyboard.press("Escape");
  await button(page, "Rewind").click();
  const panel = page.getByTestId("rewind");
  const slider = panel.getByRole("slider");
  await slider.fill(await slider.getAttribute("max"));
  await expect(panel.getByText("Now")).toBeVisible();
  const from = await count(page);
  await slider.fill("0");
  await expect(panel.getByText("Now")).toHaveCount(0);
  await button(page, "Play from here").click();
  await wentBack(page, from, 60);
});

test("it can be turned off", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("pico_rewind", "false"));
  await start(page);
  await playTo(page, 120);
  await expect(page.locator("[data-control=rewind]")).toHaveCount(0);
  await page.keyboard.down("Backspace");
  await page.waitForTimeout(400);
  await expect(label(page)).toHaveCount(0);
  await page.keyboard.up("Backspace");
  await page.keyboard.press("Escape");
  await expect(button(page, "Resume")).toBeVisible();
  await expect(button(page, "Rewind")).toHaveCount(0);

  // from the settings of the paused game, it starts right away
  await button(page, "Settings").click();
  await page.getByRole("button", { name: /^Games and saves/ }).click();
  await page.getByRole("switch", { name: /^Rewind/ }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await button(page, "Resume").click();
  await expect(page.locator("[data-control=rewind]")).toHaveCount(1);
  await playTo(page, (await count(page)) + 120);
  await page.keyboard.press("Escape");
  await expect(button(page, "Rewind")).toBeVisible();
});
