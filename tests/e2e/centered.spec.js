import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/*
 * Measures real pixels: how much room there is around a letter on its button.
 * The PICO-8 font has empty space on one side, so "centered" in CSS is not.
 */
async function room(page, locator) {
  const box = await locator.boundingBox();
  const picture = await page.screenshot({ clip: box, scale: "device" });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const i = (y * image.width + x) * 4;
        if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 200) continue;
        [left, right] = [Math.min(left, x), Math.max(right, x)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
      }
    }
    return { left, right: image.width - 1 - right, top, bottom: image.height - 1 - bottom, letter: right - left + 1 };
  }, picture.toString("base64"));
}

async function play(page) {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  const cart = Buffer.from(makeP8("function _draw() cls(0) end"));
  await (await chooser).setFiles([{ name: "black.p8", mimeType: "text/plain", buffer: cart }]);
  await page.locator("[data-game]").first().click();
  await expect.poll(() => page.evaluate(() => !!document.querySelector("iframe")?.contentWindow.P8?.running)).toBe(true);
  await expect(page.getByTestId("loading")).toHaveCount(0);
}

const SCREENS = [
  ["small phone", 320, 568, 1],
  ["phone", 393, 852, 1],
  ["large phone, moved and larger", 430, 932, 1.35],
  ["phone, smaller", 390, 844, 0.7],
  ["sideways", 852, 393, 1],
  ["tablet", 820, 1180, 1.1],
];
for (const [name, width, height, scale] of SCREENS) {
  test(`O and X are in the middle: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((scale) => {
      const moved = { upper: { scale, ...(scale > 1 && { x: 0.813, y: 0.377 }) }, lower: { scale, ...(scale > 1 && { x: 0.6, y: 0.7 }) } };
      localStorage.setItem("pico_controls", JSON.stringify({ portrait: moved, landscape: moved }));
    }, scale);
    await play(page);
    for (const label of ["o", "x"]) {
      const { left, right, top, bottom, letter } = await room(page, page.locator(`[data-button="${label}"]`));
      expect({ label, x: left - right, y: top - bottom }).toEqual({ label, x: 0, y: 0 });
      expect(letter).toBeGreaterThan(20);
    }
  });
}

test("the pause menu is centered", async ({ page }) => {
  await play(page);
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5); // no highlight
  await page.waitForTimeout(300);
  for (const name of ["Resume", "Save state", "More"]) {
    const { left, right, top, bottom } = await room(page, page.getByRole("button", { name, exact: true }));
    // half a letter pixel at most
    expect(Math.abs(left - right), name).toBeLessThanOrEqual(5);
    expect(Math.abs(top - bottom), name).toBeLessThanOrEqual(5);
  }
});
