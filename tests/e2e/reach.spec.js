import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/*
 * Everything a finger can use has to be reachable with a gamepad. Walks through
 * each screen in all four directions and compares with what is there.
 */
const file = (name, bytes) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) });

async function setUp(page) {
  await page.goto("/");
  await page.evaluate(() => {
    window.pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    navigator.getGamepads = () => [window.pad];
    window.dispatchEvent(new Event("gamepadconnected"));
  });
}

/** Names of the controls that cannot be reached in what is on top. */
const unreachable = (page) =>
  page.evaluate(async () => {
    const frames = async (n) => {
      while (n--) await new Promise((r) => requestAnimationFrame(r));
    };
    const press = async (button) => {
      window.pad.buttons[button].pressed = true;
      await frames(2);
      window.pad.buttons[button].pressed = false;
      await frames(2);
    };
    const roots = document.querySelectorAll("[role=dialog], [data-testid=pause-menu], [data-testid=game-settings]");
    const root = [...roots].at(-1) || document.querySelector("#app");
    const controls = () =>
      [...root.querySelectorAll("button, input, a[href], [role=switch], [role=button]")].filter((el) => !el.disabled && el.getClientRects().length);
    const focused = () => root.querySelector("[data-focused]");
    const seen = new Set();
    const explored = new Set();
    const [UP, DOWN, LEFT, RIGHT] = [12, 13, 14, 15];
    await press(DOWN);
    // along the edges, and sideways from everywhere
    for (const main of [UP, DOWN, UP, DOWN]) {
      for (let still = 0, steps = 0; still < 2 && steps < 80; steps++) {
        const before = focused();
        seen.add(before);
        const sideways = explored.has(before) ? [] : [[RIGHT, LEFT], [LEFT, RIGHT]];
        explored.add(before);
        for (const [side, back] of sideways) {
          let moves = 0;
          for (let last = focused(); moves < 8; moves++) {
            await press(side);
            seen.add(focused());
            if (focused() === last) break;
            last = focused();
          }
          while (moves--) await press(back);
        }
        await press(main);
        seen.add(focused());
        still = focused() === before ? still + 1 : 0;
      }
    }
    return controls()
      .filter((el) => !seen.has(el))
      .map((el) => el.getAttribute("aria-label") || el.textContent.trim() || el.placeholder || el.outerHTML.slice(0, 80));
  });

async function addGames(page, names) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles(names.map((n) => file(`${n}.p8`, makeP8("function _draw() cls(1) end"))));
  await expect(page.locator("[data-game]")).toHaveCount(names.length);
}

test("the empty library and its import menu", async ({ page }) => {
  await setUp(page);
  await expect(page.getByText("No games yet")).toBeVisible();
  expect(await unreachable(page), "empty library").toEqual([]);
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.waitForTimeout(300);
  expect(await unreachable(page), "import menu").toEqual([]);
});

test("the library and the menu of a game", async ({ page }) => {
  await setUp(page);
  await addGames(page, ["a", "b", "c", "d", "e"]);
  await page.locator("[data-game]").first().click({ button: "right" });
  await page.waitForTimeout(300);
  expect(await unreachable(page), "game menu").toEqual([]);
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await page.waitForTimeout(300);
  expect(await unreachable(page), "library").toEqual([]);
});

for (const [name, path] of [["settings", "settings"], ["controls", "settings/controls"], ["picture and sound", "settings/screen"], ["games", "settings/games"], ["sync", "settings/sync"], ["keyboard", "settings/input"], ["players", "settings/players"], ["join", "join"], ["saves", "settings/saves"]]) {
  test(`the ${name} screen`, async ({ page }) => {
    await setUp(page);
    await page.evaluate((path) => (location.hash = `#/${path}`), path);
    await page.waitForTimeout(500);
    expect(await unreachable(page)).toEqual([]);
  });
}

async function pauseGame(page) {
  await setUp(page);
  await addGames(page, ["a", "b"]);
  await page.locator("[data-game]").first().click();
  await expect.poll(() => page.evaluate(() => !!document.querySelector("iframe")?.contentWindow.P8?.running)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeVisible();
}

test("the pause menu", async ({ page }) => {
  await pauseGame(page);
  expect(await unreachable(page), "pause menu").toEqual([]);
  await page.getByRole("button", { name: "Save state" }).click();
  await expect(page.getByTestId("pause-menu")).toBeHidden();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Load state" }).click();
  await page.waitForTimeout(200);
  expect(await unreachable(page), "load state").toEqual([]);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "More" }).click();
  expect(await unreachable(page), "more").toEqual([]);
});

test("the settings in a game", async ({ page }) => {
  await pauseGame(page);
  await page.getByRole("button", { name: "Settings" }).click();
  expect(await unreachable(page), "settings in a game").toEqual([]);
  for (const name of [/^Controls/, /^Picture and sound/, /^Players/, /^Games and saves/]) {
    await page.getByRole("button", { name }).click();
    await page.waitForTimeout(200);
    expect(await unreachable(page), `${name} in a game`).toEqual([]);
    await page.getByRole("button", { name: "Back", exact: true }).click();
  }
});

test("moving the controls", async ({ page }) => {
  await pauseGame(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Controls/ }).click();
  await page.getByRole("button", { name: /Move controls/ }).click();
  await page.waitForTimeout(200);
  expect(await unreachable(page), "moving controls").toEqual([]);

  // carrying a control: confirm, a few steps down, confirm
  const place = () => page.locator('[data-edit="dpad"]').evaluate((el) => el.getBoundingClientRect().top);
  await page.locator('[data-edit="dpad"]').evaluate((el) => el.click());
  // it springs to where it goes
  const rest = () => expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  await rest();
  const before = await place();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await rest();
  expect(await place()).toBeCloseTo(before - 30, 0);
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  expect(await place()).toBeCloseTo(before - 30, 0);
});
