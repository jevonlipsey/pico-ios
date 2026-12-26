import { expect, test } from "@playwright/test";

const links = Array.from({ length: 30 }, (_, i) => ({
  url: `https://someone.itch.io/game-${i}`,
  title: `Game number ${i} with a rather long name to fold`,
  hint: "by someone",
}));

async function open(page, list = links, known = []) {
  await page.goto("/tests/e2e/list.html");
  await page.waitForFunction(() => window.lab);
  await page.evaluate(([l, k]) => window.lab.open(l, k), [list, known]);
}

/** Waits for the n-th download to be asked for, then answers it. */
async function answer(page, n, error) {
  await page.waitForFunction((count) => window.lab.calls.length === count, n);
  await page.evaluate((message) => window.lab.answer(message), error);
}

const calls = (page) => page.evaluate(() => window.lab.calls.map((c) => c.url));

test("choosing, adding and trying the failed one again", async ({ page }) => {
  await open(page, links.slice(0, 4), [links[3].url]);
  const known = page.getByRole("checkbox", { name: /Game number 3 / });
  await expect(known).toBeDisabled();
  await expect(known).toContainText("In library");
  await expect(known).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Add 3 games" })).toBeVisible();

  await page.getByRole("button", { name: "None" }).click();
  await expect(page.getByRole("button", { name: "Add 0 games" })).toBeDisabled();
  await page.getByRole("button", { name: "Select all" }).click();
  await page.getByRole("checkbox", { name: /Game number 1 / }).click();
  await page.getByRole("button", { name: "Add 2 games" }).click();

  await expect(page.getByText("1 of 2")).toBeVisible();
  await expect(page.getByText(links[0].title)).toBeVisible();
  await answer(page, 1);
  await answer(page, 2, "HTTP 404");
  await expect(page.getByText("Added 1 game, 1 failed")).toBeVisible();
  await expect(page.getByText("This game does not exist")).toBeVisible();

  await page.getByRole("button", { name: "Try again" }).click();
  await answer(page, 3);
  await expect(page.getByText("Added 2 games")).toBeVisible();
  expect(await calls(page)).toEqual([links[0].url, links[2].url, links[2].url]);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("cancelling finishes the current download and starts no other", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Add 30 games" }).click();
  await page.waitForFunction(() => window.lab.calls.length === 1);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Stopping..." })).toBeDisabled();
  await answer(page, 1);
  await expect(page.getByText("Cancelled. 29 games not added.")).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
});

test("keyboard: choose, add, cancel and close", async ({ page }) => {
  await open(page, links.slice(0, 3));
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("[data-focused]")).toHaveText("Add 3 games");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Add 2 games" })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("[data-focused]")).toHaveText("Cancel");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.lab.calls.length === 1);
  await expect(page.locator("[data-focused]")).toHaveText("Cancel");
  await page.keyboard.press("Escape");
  await answer(page, 1);
  await expect(page.locator("[data-focused]")).toHaveText("Done");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.lab.closed)).toBe(1);
});

for (const [name, viewport] of [
  ["portrait", { width: 320, height: 568 }],
  ["landscape", { width: 568, height: 320 }],
]) {
  test(`fits a small screen in ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    const add = page.getByRole("button", { name: "Add 30 games" });
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Select all" })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: `node_modules/.cache/list-${name}.png` });
    // the list scrolls on its own, the buttons stay
    await page.getByRole("checkbox", { name: /Game number 29 / }).scrollIntoViewIfNeeded();
    await expect(add).toBeInViewport({ ratio: 1 });
  });
}
