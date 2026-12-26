import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/* Going back in a running game, and fast forward. */

// draws the number of its frame as 15 dots, so every picture says when it was
const CART = {
  name: "count.p8",
  mimeType: "text/plain",
  buffer: Buffer.from(
    makeP8(
      "n=0 function _update60() n+=1 poke(0x5f80,n&255) poke(0x5f81,n>>8) end " +
        "function _draw() cls(1) rectfill(0,60,n%128,68,12) for i=0,14 do pset(i,0,n\\2^i%2*7) end end",
    ),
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
const button = (page, name) => page.getByRole("button", { name, exact: true });
const label = (page) => page.getByTestId("rewinding");
const control = (page, name) => page.locator(`[data-control=${name}]`);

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

/** Notes on every frame which one the picture shows, and if the game is paused. */
const watchPictures = (page) =>
  page.evaluate(() => {
    const w = document.querySelector("iframe").contentWindow;
    window.seen = [];
    const look = () => {
      const { data } = w.document.getElementById("canvas").getContext("2d").getImageData(0, 0, 15, 1);
      let n = 0;
      for (let i = 0; i < 15; i++) if (data[i * 4] > 200) n += 2 ** i;
      window.seen.push([n, w.P8.paused, performance.now()]);
      requestAnimationFrame(look);
    };
    look();
  });
const pictures = (page) => page.evaluate(() => window.seen);

/** It went back, and goes on. */
async function wentBack(page, from, atLeast) {
  await isPlaying(page);
  await expect.poll(() => count(page)).toBeLessThan(from - atLeast);
  await playTo(page, from - atLeast);
}
const middle = async (locator) => {
  const box = await locator.boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};

test("holding goes back smoothly, faster and faster, and goes on without a jump", async ({ page }) => {
  await start(page);
  await playTo(page, 700);
  await watchPictures(page);
  await page.keyboard.down("Backspace");
  await expect(label(page)).toBeVisible();
  const from = await count(page);
  await page.waitForTimeout(1800);
  // nothing happened to the game yet
  expect(await count(page)).toBe(from);
  await page.keyboard.up("Backspace");
  await expect(label(page)).toHaveCount(0);
  await isPlaying(page);
  await page.waitForTimeout(300);
  const seen = await pictures(page);
  await wentBack(page, from, 100);

  const first = seen.findIndex(([, isPaused]) => isPaused);
  const last = seen.findLastIndex(([, isPaused]) => isPaused);
  const back = seen.slice(first, last + 1);
  const at = (ms) => back.find(([, , time]) => time >= back[0][2] + ms)[0];
  // gently at first: about half a second of the game in the first half second
  expect(from - at(500)).toBeGreaterThan(8);
  expect(from - at(500)).toBeLessThan(70);
  expect(at(1000) - at(1500)).toBeGreaterThan((at(0) - at(500)) * 1.5);
  // many pictures instead of one every 30 frames
  expect(new Set(back.map(([n]) => n)).size).toBeGreaterThan(40);
  // where it rests is where it goes on
  const [rest] = seen[last];
  const [next] = seen[last + 2];
  expect(next - rest).toBeGreaterThanOrEqual(0);
  expect(next - rest).toBeLessThanOrEqual(5);
});

test("the shoulder buttons work while they are held", async ({ page }) => {
  await start(page);
  await playTo(page, 300);
  const from = await count(page);
  await page.mouse.move(...(await middle(control(page, "rewind"))));
  await page.mouse.down();
  await expect(control(page, "rewind")).toHaveClass(/bg-white\/60/);
  await expect(label(page)).toHaveText(/<< [1-9]\.\d/);
  await page.mouse.up();
  await expect(label(page)).toHaveCount(0);
  await wentBack(page, from, 0);

  await page.mouse.move(...(await middle(control(page, "fast"))));
  await page.mouse.down();
  await expect(control(page, "fast")).toHaveClass(/bg-white\/60/);
  const rate = () => engine(page, (w) => w.P8.rate);
  await expect.poll(rate).toBe(3);
  const [a, before] = [await count(page), Date.now()];
  await page.waitForTimeout(1000);
  const perSecond = ((await count(page)) - a) / ((Date.now() - before) / 1000);
  expect(perSecond).toBeGreaterThan(120);
  await page.mouse.up();
  await expect.poll(rate).toBe(1);
});

test("fast forward gets there and back in steps", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const w = document.querySelector("iframe").contentWindow;
    window.rates = [];
    const look = () => (window.rates.push(w.P8.rate), requestAnimationFrame(look));
    look();
  });
  await page.keyboard.down("Tab");
  await page.waitForTimeout(900);
  await page.keyboard.up("Tab");
  await page.waitForTimeout(900);
  const rates = await page.evaluate(() => window.rates);
  expect(Math.max(...rates)).toBe(3);
  expect(rates.at(-1)).toBe(1);
  const steps = rates.slice(1).map((rate, i) => Math.abs(rate - rates[i]));
  expect(Math.max(...steps)).toBeLessThan(0.7);
});

test("a short touch does nothing, and a thumb that slides over it neither", async ({ page }) => {
  await start(page);
  await playTo(page, 120);
  const [x, y] = await middle(control(page, "rewind"));
  const before = await count(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(40);
  await page.mouse.up();
  await expect(label(page)).toHaveCount(0);
  await isPlaying(page);
  await playTo(page, before + 10);

  for (const [from, to] of [["dpad", "rewind"], ["upper", "fast"]]) {
    await page.mouse.move(...(await middle(control(page, from))));
    await page.mouse.down();
    await page.mouse.move(...(await middle(control(page, to))), { steps: 5 });
    await page.waitForTimeout(300);
    await expect(label(page)).toHaveCount(0);
    expect(await engine(page, (w) => w.P8.rate)).toBe(1);
    await page.mouse.up();
  }
});

for (const [name, width, height] of [["upright", 390, 844], ["sideways", 844, 390]]) {
  test(`they are in the top corners beside the game, and go back there: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    const box = (what) => control(page, what).boundingBox();
    const game = await page.locator("iframe").boundingBox();
    const [rewind, fast, dpad, o] = [await box("rewind"), await box("fast"), await box("dpad"), await box("upper")];
    const isUpright = width < height;
    if (isUpright) expect(rewind.y).toBeGreaterThanOrEqual(game.y + game.height);
    else {
      expect(rewind.y).toBe(10);
      expect(rewind.x + rewind.width).toBeLessThanOrEqual((width - height) / 2);
      expect(fast.x).toBeGreaterThanOrEqual((width + height) / 2);
    }
    expect(rewind.y + rewind.height).toBeLessThanOrEqual(dpad.y);
    expect(fast.y + fast.height).toBeLessThanOrEqual(o.y);
    expect(rewind.x).toBeCloseTo(width - fast.x - fast.width, -0.5);
    expect(rewind.width).toBeGreaterThan(rewind.height * 1.8);

    // moved and resized like the others, and nothing else moves with it
    await page.keyboard.press("Escape");
    await button(page, "Settings").click();
    await page.getByRole("button", { name: /^Controls/ }).click();
    await page.getByRole("button", { name: /Move controls/ }).click();
    await page.locator('[data-edit="rewind"]').hover();
    await page.mouse.down();
    await page.mouse.move(rewind.x + rewind.width / 2 + 60, rewind.y + rewind.height / 2 + 30, { steps: 4 });
    await page.mouse.up();
    await page.getByRole("slider").fill("0.7");
    const moved = await box("rewind");
    expect(moved.x).toBeGreaterThan(rewind.x + 40);
    expect(moved.width).toBeLessThan(rewind.width * 0.8);
    expect([await box("dpad"), await box("fast")]).toEqual([dpad, fast]);
    await button(page, "Reset").click();
    await expect.poll(() => box("rewind")).toEqual(rewind);
  });
}

for (const look of ["off", "soft", "crt"]) {
  test(`the tape is there while rewinding, and gone after: ${look}`, async ({ page }) => {
    await page.addInitScript((look) => localStorage.setItem("pico_shader", look), look);
    const errors = [];
    page.on("console", (message) => /crt|webgl|shader/i.test(message.text()) && errors.push(message.text()));
    await start(page);
    await playTo(page, 200);
    const screen = page.getByTestId("screen-fx");
    const visibility = () => screen.evaluate((el) => el.style.visibility);
    expect(await visibility()).toBe(look === "off" ? "hidden" : "");
    await page.keyboard.down("Backspace");
    await expect(label(page)).toBeVisible();
    await expect.poll(visibility).toBe("");
    expect(await screen.evaluate((el) => el.width)).toBeGreaterThan(300);
    await page.keyboard.up("Backspace");
    await isPlaying(page);
    await expect.poll(visibility).toBe(look === "off" ? "hidden" : "");
    if (look === "off") expect(await screen.evaluate((el) => el.width)).toBe(1);
    expect(errors).toEqual([]);
  });
}

test("choosing a moment from the pause menu, with the keyboard", async ({ page }) => {
  await start(page);
  await playTo(page, 300);
  await page.keyboard.press("Escape");
  const from = await count(page);
  // time in the menu is not time in the game
  await page.waitForTimeout(1500);
  await button(page, "Rewind").click();
  const panel = page.getByTestId("rewind");
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await expect(panel.getByText("Now")).toBeVisible();

  // cancelling changes nothing
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(panel.getByText("1.0 seconds back")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  expect(await count(page)).toBe(from);

  await button(page, "Rewind").click();
  await watchPictures(page);
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  await expect(panel.getByText("2.5 seconds back")).toBeVisible();
  // the pictures in between were there too
  expect(new Set((await pictures(page)).map(([n]) => n)).size).toBeGreaterThan(8);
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
  const from = await count(page);
  await slider.fill("0");
  await expect(panel.getByText(/^[2-9]\.\d seconds back$/)).toBeVisible();
  await slider.fill(await slider.getAttribute("max"));
  await expect(panel.getByText("Now")).toBeVisible();
  await slider.fill("0");
  await expect(panel.getByText(/^[2-9]\.\d seconds back$/)).toBeVisible();
  await button(page, "Play from here").click();
  await wentBack(page, from, 60);
});

test("they make room again when the size of the window changes", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("pico_touch_players", "[0,1]"));
  await page.setViewportSize({ width: 844, height: 390 });
  await start(page);
  const both = async () => [await control(page, "rewind").boundingBox(), await control(page, "fast").boundingBox()];
  const [rewind, fast] = await both();
  expect(rewind.x + rewind.width).toBeLessThanOrEqual(227);
  expect(fast.x).toBeGreaterThanOrEqual(617);
  // here the game takes the whole width
  await page.setViewportSize({ width: 980, height: 1030 });
  await expect.poll(async () => (await both())[0].y).toBeLessThan(80);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(both).toEqual([rewind, fast]);
});

test("it can be turned off", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("pico_rewind", "false"));
  await start(page);
  await playTo(page, 120);
  await expect(control(page, "rewind")).toHaveCount(0);
  await expect(control(page, "fast")).toHaveCount(1);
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
  await expect(control(page, "rewind")).toHaveCount(1);
  await playTo(page, (await count(page)) + 120);
  await page.keyboard.press("Escape");
  await expect(button(page, "Rewind")).toBeVisible();
});

test("what says that it rewinds fades as soon as the button is let go", async ({ page }) => {
  await start(page);
  await playTo(page, 400);
  await page.keyboard.down("Backspace");
  await expect(label(page)).toBeVisible();
  await page.waitForTimeout(600);
  // the picture still comes to rest then, so the game does not run yet
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="rewinding"]');
    new MutationObserver((_, me) => {
      if (!el.classList.contains("label-leave-active")) return;
      me.disconnect();
      window.faded = { isPaused: document.querySelector("iframe").contentWindow.P8.paused, time: getComputedStyle(el).transitionDuration };
    }).observe(el, { attributes: true, attributeFilter: ["class"] });
  });
  await page.keyboard.up("Backspace");
  await expect(label(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.faded)).toEqual({ isPaused: true, time: "0.3s" });
  await isPlaying(page);
});

test("a chosen speed is only told for a moment", async ({ page }) => {
  await start(page);
  const winding = page.getByTestId("winding");
  await page.keyboard.press("Escape");
  await button(page, "More").click();
  await button(page, "Speed: 1x").click();
  for (let i = 0; i < 2; i++) await page.keyboard.press("Escape");
  await expect(winding).toBeVisible();
  await expect(winding).toHaveCount(0);
  expect(await engine(page, (w) => w.P8.rate)).toBeGreaterThan(1);
  await page.keyboard.down("Tab");
  await expect(winding).toBeVisible();
  await page.keyboard.up("Tab");
  await expect(winding).toHaveCount(0);
});
