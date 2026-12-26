import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

const library = (page) => page.getByTestId("library");
const header = (page) => page.getByTestId("library-header");
const toTop = (page) => page.getByRole("button", { name: "Back to top" });
const scrollTo = (page, top) => library(page).evaluate((el, top) => el.scrollTo(0, top), top);
const focused = (page) => page.evaluate(() => document.querySelector("[data-focused]")?.getAttribute("aria-label") ?? "");

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles(
    Array.from({ length: 40 }, (_, i) => ({
      name: `game${String(i + 10)}.p8`,
      mimeType: "application/octet-stream",
      buffer: Buffer.from(makeP8(`n=${i} function _draw() cls(1) end`)),
    })),
  );
  await expect(page.locator("[data-game]")).toHaveCount(40);
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

test("search and sorting stay, and a button goes back to the top", async ({ page }) => {
  await expect(toTop(page)).toHaveCount(0);
  await scrollTo(page, 900);
  await expect(toTop(page)).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Recent" })).toBeInViewport({ ratio: 1 });
  await toTop(page).click();
  await expect.poll(() => library(page).evaluate((el) => el.scrollTop)).toBe(0);
  await expect(toTop(page)).toHaveCount(0);
});

test("a held direction goes through the games, not into the header", async ({ page }) => {
  const cards = page.locator("[data-game]");
  await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(60);
  }
  const deep = await focused(page);
  expect(deep).toMatch(/^game/i);
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("ArrowUp");
    expect(await focused(page)).toMatch(/^game/i);
    // nothing it stops at is behind the header
    await expect
      .poll(async () => (await page.locator("[data-focused]").boundingBox()).y - (await header(page).boundingBox()).y - (await header(page).boundingBox()).height)
      .toBeGreaterThan(0);
  }
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(60);
  }
  expect(await focused(page)).not.toMatch(/^game/i);
  await expect(cards.first()).toBeInViewport();
});

for (const width of [320, 375, 390, 430]) {
  test(`the header stays as high while the button is there: ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const { height } = await header(page).boundingBox();
    await scrollTo(page, 900);
    await expect(toTop(page)).toBeVisible();
    expect((await header(page).boundingBox()).height).toBe(height);
    const [title, button] = [await page.getByRole("heading", { name: "Library" }).boundingBox(), await toTop(page).boundingBox()];
    expect(button.x).toBeGreaterThanOrEqual(title.x + title.width - 1);
    expect(await library(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });
}

for (const [name, size, columns] of [
  ["a large iPhone", { width: 932, height: 430 }, 5],
  ["an iPhone", { width: 844, height: 390 }, 5],
  ["a small iPhone", { width: 667, height: 375 }, 4],
]) {
  test(`sideways there is room for more: ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    const rows = await page.locator("[data-game]").evaluateAll((all) => all.map((el) => el.offsetTop));
    expect(rows.filter((top) => top === rows[0])).toHaveLength(columns);
    // the header is one line
    expect((await header(page).boundingBox()).height).toBeLessThan(size.height * 0.3);
    expect(await library(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });
}
