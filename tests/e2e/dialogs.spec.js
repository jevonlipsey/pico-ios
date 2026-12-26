import { expect, test } from "@playwright/test";

/* Dialogs, toasts, switches and sliders: what their motion must not break. */

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("/#/settings/controls");
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

const row = (page) => page.getByRole("button", { name: /Button style/ });
const sheet = (page) => page.getByRole("dialog", { name: "Button style" });
const panel = (page) => page.locator("[role=dialog] .dialog-panel");
const offset = (page) => panel(page).evaluate((el) => parseFloat(el.style.translate.split(" ")[1]) || 0);
/** Where the sheet is once nothing moves it anymore. */
const isAtRest = (page) =>
  expect.poll(() => panel(page).evaluate((el) => el.getAnimations().length === 0 && getComputedStyle(el).transform === "none")).toBe(true);

/** A finger on the title of the sheet that goes down, and may rest before letting go. */
async function pull(page, distance, { rest = 0, steps = 10 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const { x, y, width } = await sheet(page).getByRole("heading").boundingBox();
  const at = (type, down) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: down === undefined ? [] : [{ x: x + width / 2, y: y + down }] });
  await at("touchStart", 4);
  for (let i = 1; i <= steps; i++) await at("touchMove", 4 + (distance * i) / steps);
  if (rest) await page.waitForTimeout(rest);
  await at("touchEnd");
}

test("a sheet can be pulled down to close it, a small pull lets it spring back", async ({ page }) => {
  await row(page).click();
  await isAtRest(page);
  await pull(page, 50, { rest: 150 });
  await expect.poll(() => offset(page)).toBe(0);
  await expect(sheet(page)).toBeVisible();
  await pull(page, 320);
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  await expect(page.locator(".dialog-dim")).toBeHidden();
  await expect(row(page)).toContainText("Classic");
});

test("a dialog takes input from the start, and leaves nothing behind", async ({ page }) => {
  await row(page).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  await row(page).click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  await expect(row(page)).toContainText("Glass");
  // also closed in the middle of opening, with a finger on what is underneath right after
  await row(page).click();
  await sheet(page).getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("switch", { name: /Swap O and X/ }).click();
  await expect(page.getByRole("switch", { name: /Swap O and X/ })).toBeChecked();
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
});

test("the dim stays between one dialog and the next", async ({ page }) => {
  await page.evaluate(async () => {
    const { useDialogs } = await import("/src/composables/useDialogs.js");
    const { choose, confirm } = useDialogs();
    choose({ title: "Save", options: [{ label: "Delete", value: 1 }] }).then(() => confirm({ title: "Delete this save?" }));
  });
  const dim = page.locator(".dialog-dim");
  await expect(dim).toHaveCSS("opacity", "1");
  await page.evaluate(() => {
    window.least = 1;
    const watch = () => {
      window.least = Math.min(window.least, Number(getComputedStyle(document.querySelector(".dialog-dim")).opacity));
      window.watching = requestAnimationFrame(watch);
    };
    watch();
  });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Delete this save?" })).toBeVisible();
  await expect(page.locator("[role=dialog]")).toHaveCount(1);
  expect(await page.evaluate(() => window.least)).toBe(1);
});

test("a switch pressed twice in a row ends where it began", async ({ page }) => {
  const swap = page.getByRole("switch", { name: /Swap O and X/ });
  const knob = swap.locator(".switch-knob");
  await swap.click();
  await swap.click();
  await expect(swap).not.toBeChecked();
  await expect(knob).toHaveCSS("translate", "none");
  await swap.click();
  await swap.click();
  await swap.click();
  await expect(swap).toBeChecked();
  await expect(knob).toHaveCSS("translate", "20px");
});

test("a slider is filled up to its value", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Button opacity" });
  const fill = () => slider.evaluate((el) => Number(el.style.getPropertyValue("--fill")));
  await expect.poll(fill).toBe(1);
  await slider.fill(await slider.getAttribute("min"));
  await expect.poll(fill).toBe(0);
  // also when the app sets it
  await slider.evaluate((el) => (el.value = el.max));
  await expect.poll(fill).toBe(1);
});

test("a second message takes the place of the first", async ({ page }) => {
  await page.evaluate(async () => {
    const { useToast } = await import("/src/composables/useToast.js");
    window.toast = useToast().showToast;
    window.toast("Backup ready");
  });
  const status = page.getByRole("status");
  await expect(status).toHaveText("Backup ready");
  await page.evaluate(() => window.toast("Everything is up to date", { duration: 800 }));
  await expect(status).toHaveText("Everything is up to date");
  await expect(status).toHaveCount(1);
  await expect(status).toHaveCSS("pointer-events", "none");
  await expect(status).toHaveCount(0);
});

test("with less motion nothing slides", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await row(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(panel(page)).toHaveCSS("transform", "none");
  await pull(page, 320);
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
});

test("a short quick flick is enough", async ({ page }) => {
  await row(page).click();
  // a busy computer may be too slow for a flick, then the sheet comes back
  await expect(async () => {
    await isAtRest(page);
    await pull(page, 130, { steps: 3 });
    await expect(page.locator("[role=dialog]")).toHaveCount(0, { timeout: 1000 });
  }).toPass();
});
