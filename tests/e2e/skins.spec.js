import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/* The looks of the touch controls. "Classic", the default, is what the other tests see. */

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

const store = (page, values) =>
  page.addInitScript((values) => {
    // only once, or a reload would undo what was changed since
    if (sessionStorage.getItem("stored")) return;
    sessionStorage.setItem("stored", "1");
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  }, values);

const control = (page, name) => page.locator(`[data-control="${name}"]`);

/** How much room there is around the letter of a button, in real pixels. See centered.spec.js. */
async function room(page, locator) {
  const picture = await page.screenshot({ clip: await locator.boundingBox(), scale: "device" });
  // not every look has white letters
  const color = await locator.evaluate((el) => getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number));
  return page.evaluate(async ([data, color]) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const i = (y * image.width + x) * 4;
        if (color.some((value, channel) => Math.abs(value - pixels[i + channel]) > 45)) continue;
        [left, right] = [Math.min(left, x), Math.max(right, x)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
      }
    }
    return { left, right: image.width - 1 - right, top, bottom: image.height - 1 - bottom, letter: right - left + 1 };
  }, [picture.toString("base64"), color]);
}

const SCREENS = [
  ["small phone", 320, 568, 1],
  ["phone", 393, 852, 1],
  ["large phone, moved and larger", 430, 932, 1.35],
  ["phone, smaller", 390, 844, 0.7],
  ["sideways", 852, 393, 1],
  ["tablet", 820, 1180, 1.1],
];
for (const skin of ["glass", "pixel", "outline", "shapes", "gems", "16bit", "cube"]) {
  // the last four only differ in their colours
  const screens = ["glass", "pixel", "outline"].includes(skin) ? SCREENS : SCREENS.slice(1, 2);
  for (const [name, width, height, scale] of screens) {
    test(`${skin}: O and X are in the middle: ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // clear of Select and Start, whose pixel art is opaque and would cover the letter
      const moved = { upper: { scale, ...(scale > 1 && { x: 0.813, y: 0.377 }) }, lower: { scale, ...(scale > 1 && { x: 0.6, y: 0.6 }) } };
      await store(page, { pico_button_skin: skin, pico_controls: JSON.stringify({ portrait: moved, landscape: moved }) });
      await play(page);
      await expect(page.getByTestId("touch-controls")).toBeVisible();
      for (const label of ["o", "x"]) {
        const { left, right, top, bottom, letter } = await room(page, page.locator(`[data-button="${label}"]`));
        expect({ label, x: left - right, y: top - bottom }).toEqual({ label, x: 0, y: 0 });
        expect(letter).toBeGreaterThan(20);
      }
    });
  }
}

/** Puts fingers on these controls, and returns what lifts them again. */
async function hold(page, names) {
  const points = [];
  for (const name of names) {
    const box = await control(page, name).boundingBox();
    // right of the middle, which is a direction on the D-pad and the stick
    const x = box.x + box.width * (name === "dpad" ? 0.85 : 0.5);
    points.push({ clientX: x, clientY: box.y + box.height / 2, middle: box.x + box.width / 2 });
  }
  const area = page.getByTestId("touch-controls");
  await area.evaluate((element, points) => {
    element.setPointerCapture = () => {};
    points.forEach(({ clientX, clientY, middle }, pointerId) => {
      const fire = (type, x) =>
        element.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType: "touch", clientX: x, clientY }));
      // a finger that starts near the middle of the D-pad moves outwards
      const isOff = clientX !== middle;
      fire("pointerdown", isOff ? middle : clientX);
      if (isOff) fire("pointermove", clientX);
    });
  }, points);
  return () =>
    area.evaluate((element, count) => {
      for (let pointerId = 0; pointerId < count; pointerId++) {
        element.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId, pointerType: "touch" }));
      }
    }, points.length);
}

/** Everything that says how a control is painted. */
const paint = (locator) =>
  locator.evaluate((root) =>
    [root, ...root.querySelectorAll("*")].map((element) => {
      const style = getComputedStyle(element);
      return [style.backgroundColor, style.backgroundImage, style.borderColor, style.color, style.fill].join(" ");
    }),
  );

for (const skin of ["classic", "glass", "pixel", "outline", "gems"]) {
  for (const joystick of [true, false]) {
    test(`${skin}: every control shows that it is held, ${joystick ? "joystick" : "D-pad"}`, async ({ page }) => {
      await store(page, { pico_button_skin: skin, pico_use_joystick: String(joystick) });
      await play(page);
      for (const name of ["dpad", "upper", "lower", "start", "menu"]) {
        // the classic stick only moves, as it always did
        if (skin === "classic" && joystick && name === "dpad") continue;
        const before = await paint(control(page, name));
        const lift = await hold(page, [name]);
        await expect.poll(() => paint(control(page, name)), name).not.toEqual(before);
        await lift();
        await expect.poll(() => paint(control(page, name)), name).toEqual(before);
      }
    });
  }
}

for (const joystick of [true, false]) {
  test(`pixel art is made of whole pixels, ${joystick ? "joystick" : "D-pad"}`, async ({ page }) => {
    const moved = { dpad: { scale: 1.35 }, upper: { scale: 0.65 }, lower: { scale: 1.6 } };
    await store(page, {
      pico_button_skin: "pixel",
      pico_use_joystick: String(joystick),
      pico_controls: JSON.stringify({ portrait: moved, landscape: {} }),
    });
    await play(page);
    for (const [width, height] of [[320, 568], [393, 852], [852, 393]]) {
      await page.setViewportSize({ width, height });
      await expect(async () => {
        const paths = await page.locator("[data-control] path").evaluateAll((all) => all.map((path) => path.getAttribute("d")));
        expect(paths.length).toBeGreaterThan(8);
        expect(paths.filter((d) => /\.|NaN/.test(d))).toEqual([]);
      }).toPass();
    }
  });
}

test("the look is chosen over a running game, and kept", async ({ page }) => {
  await store(page, { pico_button_skin: "from a newer version" });
  await play(page);
  const openControls = async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: /^Controls/ }).click();
  };
  await openControls();
  const row = page.getByRole("button", { name: /Button style/ });
  const menu = page.getByRole("dialog", { name: "Button style" });
  await expect(row).toContainText("Classic");
  await row.click();
  await expect(menu.locator("[data-nav]")).toHaveCount(9);
  await expect(menu.locator("[aria-current]")).toHaveText("Classic");
  await menu.getByRole("button", { name: "Gems" }).click();
  await expect(row).toContainText("Gems");
  await expect(control(page, "upper")).toHaveClass(/touch-color-gems/);

  // the keyboard starts at what is chosen
  await expect(menu).toHaveCount(0);
  await row.click();
  await expect(menu.locator("[data-focused]")).toContainText("Gems");
  for (const name of ["Shapes", "Outline", "Pixel"]) {
    await page.keyboard.press("ArrowUp");
    await expect(menu.locator("[data-focused]")).toContainText(name);
  }
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(row).toContainText("Pixel");
  await row.click();
  await menu.getByRole("button", { name: "Cancel" }).click();
  await expect(row).toContainText("Pixel");
  expect(await page.evaluate(() => localStorage.getItem("pico_button_skin"))).toBe("pixel");
  await expect(control(page, "upper").locator("svg")).toHaveCount(2);

  // the editor moves them like the others, and the art follows the size
  await page.getByRole("button", { name: /Move controls/ }).click();
  const art = control(page, "dpad").locator("svg").first();
  const before = Number(await art.getAttribute("width"));
  await page.getByRole("slider", { name: "Size" }).fill("1.4");
  await expect.poll(async () => Number(await art.getAttribute("width"))).toBeGreaterThan(before);
  await page.getByRole("button", { name: "Done" }).click();

  await page.reload();
  await expect(control(page, "upper").locator("svg")).toHaveCount(2);
});
