import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/* What lies over a game moves, and never holds anything up. */

const CART = { name: "plain.p8", mimeType: "text/plain", buffer: Buffer.from(makeP8("n=0 function _update60() n+=1 end function _draw() cls(n\\30%15+1) end")) };

const engine = (page, work) =>
  page.evaluate((source) => {
    const frame = document.querySelector("iframe");
    return frame ? new Function("w", `return (${source})(w)`)(frame.contentWindow) : null;
  }, work.toString());
const isRunning = (page) =>
  expect.poll(() => engine(page, (w) => !!w.P8?.running && !w.P8.paused).catch(() => false), { timeout: 15_000 }).toBe(true);
const menu = (page) => page.getByTestId("pause-menu");
const button = (page, name) => page.getByRole("button", { name, exact: true });
const copies = (page) => page.locator(".ghost");

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles([CART]);
  await page.locator("[data-game]").first().click();
  await isRunning(page);
  await expect(page.getByTestId("loading")).toHaveCount(0);
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

/** Presses the button with this name in the very frame it appears in. True if a finger would have hit it. */
const pressAtOnce = (page, name) =>
  page.evaluate(
    (name) =>
      new Promise((resolve) => {
        const look = new MutationObserver(() => {
          const found = [...document.querySelectorAll("[data-testid=pause-menu] button")].find((b) => b.textContent.trim() === name);
          if (!found) return;
          look.disconnect();
          const { x, y, width, height } = found.getBoundingClientRect();
          const isHit = found.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          found.click();
          resolve(isHit);
        });
        look.observe(document.body, { childList: true, subtree: true });
      }),
    name,
  );

test("the menu works from its first frame, and Resume gives the game back at once", async ({ page }) => {
  const pressed = pressAtOnce(page, "More");
  await page.keyboard.press("Escape");
  expect(await pressed).toBe(true);
  await expect(button(page, "Speed: 1x")).toBeVisible();
  await button(page, "Speed: 1x").click();
  await expect(button(page, "Speed: 2x")).toBeVisible();
  await button(page, "Back").click();

  // at the moment of the click: running, and nothing of the menu is in the way
  const after = await button(page, "Resume").evaluate((resume) => {
    const { x, y, width, height } = resume.getBoundingClientRect();
    resume.click();
    return new Promise((done) =>
      queueMicrotask(() => {
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        done({ paused: document.querySelector("iframe").contentWindow.P8.paused, inMenu: !!hit.closest(".ghost, [data-testid=pause-menu]") });
      }),
    );
  });
  expect(after).toEqual({ paused: false, inMenu: false });
  await page.keyboard.down("ArrowLeft");
  await expect.poll(() => engine(page, (w) => w.pico8_buttons[0])).toBe(1);
  await page.keyboard.up("ArrowLeft");
  await expect(copies(page)).toHaveCount(0);
});

test("opening and closing as fast as it goes ends in the right state", async ({ page }) => {
  for (let i = 0; i < 9; i++) await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(1);
  await expect(copies(page)).toHaveCount(0);
  await expect(menu(page)).toHaveCSS("opacity", "1");
  expect(await engine(page, (w) => w.P8.paused)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(copies(page)).toHaveCount(0);
  await isRunning(page);
});

test("settings pages come and go without leaving anything behind", async ({ page }) => {
  await page.keyboard.press("Escape");
  await button(page, "Settings").click();
  for (const section of [/^Picture and sound/, /^Controls/]) {
    await page.getByRole("button", { name: section }).click();
    await page.getByTestId("game-settings").getByRole("button", { name: "Back", exact: true }).click();
  }
  await expect(page.getByTestId("game-settings")).toHaveCount(1);
  await expect(copies(page)).toHaveCount(0);
  await page.getByTestId("game-settings").getByRole("button", { name: "Back", exact: true }).click();
  await expect(menu(page)).toBeVisible();
  await expect(page.getByTestId("game-settings")).toHaveCount(0);
  await expect(copies(page)).toHaveCount(0);
});

const NAMES = ["dpad", "upper", "lower", "menu", "start"];
const places = (page) =>
  page.evaluate(
    (names) =>
      names.map((name) => {
        const { x, y, width, height } = document.querySelector(`[data-control="${name}"]`).getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      }),
    NAMES,
  );
const moveControls = async (page) => {
  await page.keyboard.press("Escape");
  await button(page, "Settings").click();
  await page.getByRole("button", { name: /^Controls/ }).click();
  await page.getByRole("button", { name: /Move controls/ }).click();
};
const drag = async (page, name, dx, dy) => {
  const box = await page.locator(`[data-edit="${name}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 6 });
};

test("moved controls stay inside, and Reset brings them back exactly", async ({ page }) => {
  const before = await places(page);
  await moveControls(page);
  const control = page.locator('[data-control="dpad"]');
  await drag(page, "dpad", -500, -40);
  // lifted while held, and it gives a little past the edge
  await expect(control).toHaveCSS("scale", "1.1");
  await page.mouse.up();
  await expect.poll(() => control.evaluate((el) => Math.round(el.getBoundingClientRect().x))).toBe(0);
  await drag(page, "upper", -30, 60);
  await page.mouse.up();
  await button(page, "Reset").click();
  await expect.poll(() => places(page)).toEqual(before);
  await button(page, "Done").click();
  await expect(copies(page)).toHaveCount(0);
  expect(await control.evaluate((el) => [el.style.translate, el.style.scale, el.style.transition, el.style.filter])).toEqual(["", "", "", ""]);
});

test("a control carried with the keyboard shows it", async ({ page }) => {
  await moveControls(page);
  const box = page.locator('[data-edit="dpad"]');
  await box.evaluate((el) => el.click());
  await expect(box).toHaveCSS("scale", "1.1");
  await expect(page.locator('[data-control="dpad"]')).toHaveCSS("scale", "1.1");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-control="dpad"]')).toHaveCSS("scale", "none");
});

test("with less motion things only fade", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const names = () =>
    page.evaluate(() => [...new Set(document.getAnimations().map((a) => a.animationName).filter(Boolean))]);
  await page.evaluate(() => {
    window.seen = new Set();
    document.addEventListener("animationstart", (e) => window.seen.add(e.animationName), true);
  });
  await page.keyboard.press("Escape");
  await button(page, "More").click();
  await button(page, "Back").click();
  await button(page, "Resume").click();
  await expect(copies(page)).toHaveCount(0);
  await expect.poll(names).toEqual([]);
  expect(await page.evaluate(() => [...window.seen].filter((name) => !["come", "go"].includes(name)))).toEqual([]);
});
