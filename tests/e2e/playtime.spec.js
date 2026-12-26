import { expect, test } from "@playwright/test";
import { makeCart } from "../helpers/carts.js";

const open = (page) => page.evaluate(() => window.lab.router.push("/settings/playtime"));

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("/tests/e2e/playtime.html");
  await page.waitForFunction(() => window.lab);
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

async function seed(page) {
  const bytes = [...makeCart("-- alpha")];
  await page.evaluate(async (bytes) => {
    const { library, playTime } = window.lab;
    await library.import([{ name: "alpha.p8.png", bytes: new Uint8Array(bytes) }]);
    playTime.add("alpha.p8.png", 75 * 60000, Date.now());
    playTime.add("gone.p8", 5 * 60000, Date.now() - 24 * 60 * 60000);
    await playTime.flush();
  }, bytes);
}

test("says when there is nothing yet", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Nothing here yet")).toBeVisible();
});

for (const [name, size] of [
  ["portrait", { width: 320, height: 640 }],
  ["landscape", { width: 844, height: 390 }],
]) {
  test(`shows the week and the games, ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await seed(page);
    await open(page);
    await expect(page.getByTestId("week-total")).toHaveText("1 h 20 min");
    await expect(page.getByRole("listitem", { name: /day:/ })).toHaveCount(7);
    const rows = page.locator("[data-played]");
    await expect(rows).toHaveText([/Alpha.*1 h 15 min/, /Gone.*Not in your library.*5 min/]);
    await expect(rows.first().locator("img")).toBeVisible();
    // the screen slides in
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    expect(await page.evaluate(() => [...document.querySelectorAll("main *")].every((e) => e.getBoundingClientRect().right <= innerWidth))).toBe(true);
  });
}

test("deletes only after asking, with the keyboard", async ({ page }) => {
  await seed(page);
  await open(page);
  const focused = page.locator("[data-focused]");
  const button = page.getByRole("button", { name: "Delete play times" });
  await expect(button).toBeVisible();
  await expect(async () => {
    await page.keyboard.press("ArrowDown");
    await expect(focused).toHaveText("Delete play times", { timeout: 200 });
  }).toPass();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Delete play times?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-played]")).toHaveCount(2);

  await button.click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  expect(await page.evaluate(() => window.lab.playTime.total())).toBe(0);
});
