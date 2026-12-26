import { expect, test } from "@playwright/test";
import { makeCart } from "../helpers/carts.js";

const CART = `-- flier
function _update60() end
function _draw() cls(3) end`;

const card = (page, name) => page.locator("[data-game]").filter({ hasText: name });
const ghosts = (page) => page.locator("[data-flight], [data-swap]");
const engines = (page) => page.locator("iframe");
const isPlaying = (page) =>
  expect.poll(() => page.evaluate(() => !!document.querySelector("iframe")?.contentWindow.P8?.running), { timeout: 15_000 }).toBe(true);
/** Counts what flies: it is over too soon to look for it on a busy computer. */
const flights = {
  watch: (page) => page.evaluate(() => {
    window.flights = 0;
    new MutationObserver((list) => {
      for (const { addedNodes } of list) for (const node of addedNodes) if (node.dataset?.flight === "") window.flights++;
    }).observe(document.body, { childList: true });
  }),
  count: (page) => page.evaluate(() => window.flights),
};
/** Nothing is left behind of the way there. */
async function isTidy(page) {
  await expect(ghosts(page)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => [...document.querySelectorAll("[data-game]")].filter((el) => el.style.visibility).length))
    .toBe(0);
}

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles(
    ["alpha", "beta"].map((name) => ({ name: `${name}.p8.png`, mimeType: "image/png", buffer: Buffer.from(makeCart(`-- ${name}\n${CART}`)) })),
  );
  await expect(page.locator("[data-game]")).toHaveCount(2);
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

test("the cover flies to the game and back, and leaves nothing behind", async ({ page }) => {
  await flights.watch(page);
  await card(page, "Alpha").click();
  await expect.poll(() => flights.count(page)).toBe(1);
  await isPlaying(page);
  await isTidy(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect.poll(() => flights.count(page)).toBe(2);
  await expect(engines(page)).toHaveCount(0);
  await isTidy(page);
});

test("the game's screen takes input while the cover still flies", async ({ page }) => {
  // the flight never ends, so this cannot pass by being slow
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.hasAttribute("data-flight")) animation.pause();
      return animation;
    };
  });
  await card(page, "Alpha").click();
  await isPlaying(page);
  await page.keyboard.down("KeyZ");
  await expect
    .poll(() => page.evaluate(() => document.querySelector("iframe").contentWindow.pico8_buttons[0]))
    .toBe(16);
  await page.keyboard.up("KeyZ");
  await page.locator('[data-control="menu"]').click({ force: true, position: { x: 30, y: 10 } });
  await expect(page.getByTestId("pause-menu")).toBeVisible();
});

test("back during the flight returns to the library", async ({ page }) => {
  // the engine does not arrive, so the game is still starting
  await page.route("**/engine/pico8.js*", () => {});
  await card(page, "Alpha").click();
  await expect(page.getByTestId("loading")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(engines(page)).toHaveCount(0);
  await isTidy(page);
  await expect(card(page, "Alpha")).toBeVisible();
});

test("another game can be opened at once", async ({ page }) => {
  await card(page, "Alpha").click();
  await expect(page).toHaveURL(/alpha/);
  await page.evaluate(() => history.back());
  await card(page, "Beta").click();
  await expect(page).toHaveURL(/beta/);
  await isPlaying(page);
  await expect(engines(page)).toHaveCount(1);
  await isTidy(page);
});

test("next game swaps the pictures and tidies up", async ({ page }) => {
  await card(page, "Alpha").click();
  await isPlaying(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Next game" }).click();
  await expect(page).toHaveURL(/beta/);
  await isPlaying(page);
  await isTidy(page);
});

test("Reduce Motion: nothing flies", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.evaluate(() => {
    window.moved = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if ([].concat(frames).some((f) => f.transform || f.translate || f.scale)) window.moved.push(this.className);
      return animate.call(this, frames, options);
    };
  });
  await card(page, "Alpha").click();
  await isPlaying(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  expect(await page.evaluate(() => window.moved)).toEqual([]);
  await isTidy(page);
});

test("holding a card opens its menu, and does not start it", async ({ page }) => {
  const box = await card(page, "Alpha").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.mouse.up();
  await expect(page).not.toHaveURL(/play/);
});
