import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

// left half red, right half blue. a click is written where the test can see it
const CART = "poke(0x5f2d,1) function _draw() cls(8) rectfill(64,0,127,127,12) poke(0x5f80,stat(32),stat(33)) end function _update() end";
const TALL = { width: 390, height: 844 };
const WIDE = { width: 844, height: 390 };

const box = (page, id) => page.getByTestId(id).boundingBox();
const stored = (page, key) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.setViewportSize(TALL);
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles([{ name: "alpha.p8", mimeType: "application/octet-stream", buffer: Buffer.from(makeP8(CART)) }]);
  await page.locator("[data-game]").first().click();
  await isPlaying(page);
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

const isPlaying = (page) =>
  expect.poll(() => page.evaluate(() => !!document.querySelector("iframe")?.contentWindow.P8?.running), { timeout: 15_000 }).toBe(true);

async function openSettings(page, name) {
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name }).click();
}
async function edit(page) {
  await openSettings(page, /Picture and sound/);
  await page.getByRole("button", { name: /Size and position/ }).click();
  await expect(page.getByTestId("picture-editor")).toBeVisible();
}
async function drag(page, [x, y], [dx, dy]) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2);
  await page.mouse.move(x + dx, y + dy);
  await page.mouse.up();
}

test("the picture can be moved and resized, and stays that way", async ({ page }) => {
  const before = await box(page, "picture");
  await edit(page);
  await drag(page, [200, 200], [0, 60]);
  expect(await box(page, "picture")).toMatchObject({ x: before.x, y: before.y + 60, width: before.width });
  // the corner at the top right: the one across stays, and it stays a square
  const handle = await page.locator('[data-handle="ne"]').boundingBox();
  await drag(page, [handle.x + 22, handle.y + 22], [-80, 80]);
  const small = await box(page, "picture");
  expect(small.width).toBeCloseTo(before.width - 80, 0);
  expect(small.height).toBe(small.width);
  expect(small.x).toBeCloseTo(before.x, 0);
  expect(small.y + small.height).toBeCloseTo(before.y + 60 + before.height, 0);
  await page.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await isPlaying(page);
  expect(await box(page, "picture")).toEqual(small);

  await edit(page);
  await page.getByRole("button", { name: "Reset" }).click();
  expect(await box(page, "picture")).toEqual(before);
});

test("unlocked, it can be as wide as the screen, and a tap still hits the right pixel", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await edit(page);
  await page.getByRole("switch", { name: "Lock aspect ratio" }).click();
  await page.getByRole("slider", { name: "Width" }).fill("844");
  expect(await box(page, "picture")).toEqual({ x: 0, y: 0, ...WIDE });
  // the engine fills all of it: the border of the colors is in the middle, and there is no black beside them
  const [left, right] = await page.evaluate(() => {
    const canvas = document.querySelector("iframe").contentDocument.querySelector("#canvas");
    return [getComputedStyle(canvas).objectFit, canvas.getBoundingClientRect().width];
  });
  expect([left, right]).toEqual(["fill", 844]);
  await page.getByRole("button", { name: "Done" }).click();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeHidden();
  await page.mouse.move(844 * 0.25, 390 * 0.25);
  await expect
    .poll(() => page.evaluate(() => [...document.querySelector("iframe").contentWindow.pico8_gpio.slice(0, 2)]))
    .toEqual([32, 32]);

  // locked again it is a square
  await edit(page);
  await page.getByRole("switch", { name: "Lock aspect ratio" }).click();
  expect(await box(page, "picture")).toMatchObject({ width: 390, height: 390 });
});

test("two fingers make it smaller", async ({ page }) => {
  await edit(page);
  const before = await box(page, "picture");
  await page.locator('[data-edit="picture"]').evaluate((el) => {
    const send = (type, id, x, y) =>
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", clientX: x, clientY: y }));
    // no real pointers, so they cannot be captured
    el.closest('[data-testid="picture-editor"]').setPointerCapture = () => {};
    send("pointerdown", 11, 95, 225);
    send("pointerdown", 12, 295, 225);
    send("pointermove", 11, 120, 225);
    send("pointermove", 12, 270, 225);
    send("pointerup", 11, 120, 225);
    send("pointerup", 12, 270, 225);
  });
  const after = await box(page, "picture");
  expect(Math.abs(after.width - before.width * 0.75)).toBeLessThanOrEqual(1);
  expect(after.height).toBe(after.width);
});

test("a gamepad or keyboard moves it too", async ({ page }) => {
  const before = await box(page, "picture");
  await edit(page);
  // from Done up to the picture
  const isOn = page.locator('[data-edit="picture"][data-focused]');
  for (let i = 0; i < 5 && !(await isOn.count()); i++) await page.keyboard.press("ArrowUp");
  await expect(isOn).toHaveCount(1);
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  expect(await box(page, "picture")).toMatchObject({ y: before.y + 20 });
});

test("each way of holding the device keeps its own picture and controls", async ({ page }) => {
  const place = (name) => page.locator(`[data-control="${name}"]`).boundingBox();
  const move = async (dx, dy) => {
    await openSettings(page, /Controls/);
    await page.getByRole("button", { name: /Move controls/ }).click();
    const { x, y, width, height } = await page.locator('[data-edit="upper"]').boundingBox();
    await drag(page, [x + width / 2, y + height / 2], [dx, dy]);
    await page.getByRole("button", { name: "Done" }).click();
    for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
    await expect(page.getByTestId("pause-menu")).toBeHidden();
  };
  await move(0, 60);
  const tall = await place("upper");
  await page.setViewportSize(WIDE);
  await expect.poll(async () => (await box(page, "picture")).y).toBe(0);
  await move(-30, -120);
  await edit(page);
  await page.getByRole("slider", { name: "Size" }).fill("300");
  await page.getByRole("button", { name: "Done" }).click();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
  const wide = await place("upper");

  await page.setViewportSize(TALL);
  await expect.poll(() => place("upper")).toEqual(tall);
  expect((await box(page, "picture")).width).toBe(390);
  await page.setViewportSize(WIDE);
  await expect.poll(() => place("upper")).toEqual(wide);
  expect((await box(page, "picture")).width).toBe(300);
  expect(Object.keys(await stored(page, "pico_controls"))).toEqual(["portrait", "landscape"]);
});

test("turned while the page only gets its new size after the event for it", async ({ page }) => {
  await page.setViewportSize(WIDE);
  // like an iPhone: `resize` comes, and the old size is still there
  await page.evaluate(() => {
    const root = document.querySelector('[data-testid="stage"]').closest(".fixed");
    root.style.cssText = "right:auto;bottom:auto;width:390px;height:844px";
    window.dispatchEvent(new Event("resize"));
  });
  await expect.poll(async () => (await box(page, "picture")).y).toBe(30);
  // and nothing tells when the new one is
  await page.evaluate(() => (document.querySelector('[data-testid="stage"]').closest(".fixed").style.cssText = ""));
  await expect.poll(() => box(page, "picture")).toEqual({ x: 227, y: 0, width: 390, height: 390 });
});
