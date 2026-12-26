import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/* The settings over a paused game, and taps in mouse games. */

const cart = (name, lua) => ({ name, mimeType: "text/plain", buffer: Buffer.from(makeP8(lua)) });
const PLAIN = cart("plain.p8", "n=0 function _update60() n+=1 end function _draw() cls(n\\30%15+1) end");
// counts its own time, and says what it saw of the mouse
const MOUSE = cart(
  "mouse.p8",
  `poke(0x5f2d,1) b=0 function _update()
 if stat(34)~=b then b=stat(34) if(b>0) printh("> "..b.." "..stat(32).." "..stat(33)) end
 if(b==2) x=1
end function _draw() cls(3) end`,
);

const engine = (page, work) =>
  page.evaluate((source) => {
    const frame = document.querySelector("iframe");
    return frame ? new Function("w", `return (${source})(w)`)(frame.contentWindow) : null;
  }, work.toString());
const isPlaying = (page) =>
  expect.poll(() => engine(page, (w) => !!w.P8?.running && !w.P8.paused).catch(() => false), { timeout: 15_000 }).toBe(true);
const isPaused = async (page) => expect(await engine(page, (w) => w.P8.paused)).toBe(true);

async function start(page, file) {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles([file]);
  await page.locator("[data-game]").first().click();
  await isPlaying(page);
  await expect(page.getByTestId("loading")).toHaveCount(0);
}

const openSettings = async (page, section) => {
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings" }).click();
  if (section) await page.getByRole("button", { name: section }).click();
};
const panel = (page) => page.getByTestId("game-settings");
const back = (page) => panel(page).getByRole("button", { name: "Back", exact: true }).click();
const setSlider = (page, name, value) => page.getByRole("slider", { name }).fill(String(value));

test("controls change while the game stays where it was", async ({ page }) => {
  await start(page, PLAIN);
  const ticks = () => engine(page, (w) => w.P8.ticks());
  const upper = () => page.locator('[data-control="upper"]').getAttribute("data-button");
  await openSettings(page, /^Controls/);
  await isPaused(page);
  const before = await engine(page, (w) => w.P8.pausedAt - w.SDL.startTime + w.Module.pocket8ClockOffset);
  // the controls stay in sight below the panel
  const dpad = await page.locator('[data-control="dpad"]').boundingBox();
  const box = await panel(page).boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(dpad.y);

  expect(await upper()).toBe("o");
  await page.getByRole("switch", { name: /Swap O and X/ }).click();
  expect(await upper()).toBe("x");

  await expect(page.locator('[data-control="dpad"] svg')).toHaveCount(0);
  await page.getByRole("switch", { name: /Virtual joystick/ }).click();
  await expect(page.locator('[data-control="dpad"] svg')).toHaveCount(1);

  await setSlider(page, "Button opacity", 0.5);
  await expect(page.getByTestId("touch-controls")).toHaveCSS("opacity", "0.5");
  await page.getByRole("switch", { name: /Hide on-screen controls/ }).click();
  await expect(page.locator("[data-control]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Move controls/ })).toBeDisabled();
  await page.getByRole("switch", { name: /Hide on-screen controls/ }).click();
  await expect(page.locator('[data-control="dpad"]')).toBeVisible();

  // back to the settings, the menu, the game
  await back(page);
  await back(page);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await isPaused(page);
  await page.getByRole("button", { name: "Resume" }).click();
  await isPlaying(page);
  // the same game, which does not know that time has passed
  expect((await ticks()) - before).toBeLessThan(1000);
});

test("volume and screen effect, and what a game leaves out", async ({ page }) => {
  await start(page, PLAIN);
  const gain = () => engine(page, (w) => Math.round(w.P8.volume.gain.value * 10) / 10);
  await openSettings(page);
  await expect(page.getByRole("button", { name: /^About/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Picture and sound/ }).click();
  await setSlider(page, "Game volume", 0.3);
  expect(await gain()).toBe(0.3);
  await page.getByRole("switch", { name: /Mute games/ }).click();
  expect(await gain()).toBe(0);
  await page.getByRole("switch", { name: /Mute games/ }).click();
  expect(await gain()).toBe(0.3);

  // the panel leaves the picture free
  await page.getByRole("button", { name: /Screen FX/ }).click();
  const stage = await page.getByTestId("stage").boundingBox();
  expect((await panel(page).boundingBox()).y).toBeGreaterThanOrEqual(stage.y + stage.height);

  await back(page);
  await page.getByRole("button", { name: /^Games and saves/ }).click();
  await expect(page.getByRole("button", { name: /Delete all|Test cart|Rescan/ })).toHaveCount(0);

  // a new start of the game keeps the volume
  await back(page);
  await back(page);
  await page.getByRole("button", { name: "Reset" }).click();
  await isPlaying(page);
  expect(await gain()).toBe(0.3);
});

test("saves of the running game can be loaded from the settings", async ({ page }) => {
  await start(page, PLAIN);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save state" }).click();
  await isPlaying(page);
  await openSettings(page, /^Games and saves/);
  await page.getByRole("button", { name: /^Saved games/ }).click();
  await page.locator("[data-save]").click();
  await expect(panel(page)).toHaveCount(0);
  await isPlaying(page);
});

test("the keyboard alone gets everywhere and back", async ({ page }) => {
  await start(page, PLAIN);
  await page.keyboard.press("Escape");
  const focused = page.locator("[data-focused]");
  const walkTo = async (text) => {
    for (let i = 0; i < 20; i++) {
      if ((await focused.count()) && (await focused.textContent()).includes(text)) return;
      await page.keyboard.press("ArrowDown");
    }
    throw new Error(`${text} cannot be reached`);
  };
  await walkTo("Settings");
  await page.keyboard.press("Enter");
  await walkTo("Picture and sound");
  await page.keyboard.press("Enter");
  const volume = page.getByRole("slider", { name: "Game volume" });
  for (let i = 0; i < 8 && !(await volume.getAttribute("data-focused").then((v) => v !== null)); i++) {
    await page.keyboard.press("ArrowDown");
  }
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(volume).toHaveValue("0.8");
  await page.keyboard.press("Escape");
  // where it was
  await expect(focused).toContainText("Picture and sound");
  // also after going two pages deep
  await page.keyboard.press("ArrowUp");
  await walkTo("Controls");
  await page.keyboard.press("Enter");
  await walkTo("Keyboard");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(focused).toContainText("Keyboard");
  await page.keyboard.press("Escape");
  await expect(focused).toContainText("Controls");
  await page.keyboard.press("Escape");
  await expect(focused).toContainText("Settings");
  await page.keyboard.press("Escape");
  await isPlaying(page);
});

for (const [name, width, height] of [["small phone", 320, 568], ["phone", 393, 852], ["sideways", 852, 393]]) {
  test(`nothing is cut off: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, PLAIN);
    // rows may only be further down, never too wide
    const check = async (where) => {
      // pages slide in from the side, what counts is where they end up
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
      const wide = await page.evaluate(() =>
        [...document.querySelectorAll("[data-nav], h1, h2")]
          .filter((el) => el.getClientRects().length)
          .filter((el) => {
            const { left, right } = el.getBoundingClientRect();
            return left < 0 || right > innerWidth || el.scrollWidth > el.clientWidth + 1;
          })
          .map((el) => el.textContent.trim().slice(0, 40)),
      );
      expect(wide, where).toEqual([]);
    };
    const shoot = (where) =>
      process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${width}x${height}-${where}.png` });

    await page.keyboard.press("Escape");
    await check("pause menu");
    await shoot("pause");
    await page.getByRole("button", { name: "Settings" }).click();
    await check("start");
    await shoot("main");
    for (const section of ["Controls", "Picture and sound", "Players", "Games and saves", "Sync and backup"]) {
      await page.getByRole("button", { name: new RegExp(`^${section}`) }).click();
      await check(section);
      await shoot(section.replaceAll(" ", "-"));
      await back(page);
    }

    await back(page);
    await page.getByRole("button", { name: "Exit" }).click();
    for (const path of ["", "/controls", "/screen", "/players", "/games", "/sync", "/input", "/saves"]) {
      await page.evaluate((path) => (location.hash = `#/settings${path}`), path);
      await page.waitForTimeout(400);
      await expect(page.locator("main h1")).toHaveCount(1);
      await check(`screen ${path}`);
      await shoot(`screen${path.replace("/", "-")}`);
    }
  });
}

test("a tap clicks the button the game wants, and two fingers the other", async ({ page }) => {
  await start(page, MOUSE);
  await page.evaluate(() => {
    const log = document.querySelector("iframe").contentWindow.P8;
    window.seen = [];
    log.host.onPrint = (text) => text.startsWith("> ") && window.seen.push(text.slice(2));
  });
  const seen = () => page.evaluate(() => window.seen);
  const stage = await page.getByTestId("stage").boundingBox();
  const at = (x, y) => [stage.x + (x / 128) * stage.width, stage.y + (y / 128) * stage.height];

  await page.touchscreen.tap(...at(20, 30));
  await expect.poll(seen).toEqual(["2 20 30"]);

  const finger = (type, pointerId, [clientX, clientY]) =>
    page.getByTestId("picture-touch").evaluate(
      (el, [type, init]) => el.dispatchEvent(new PointerEvent(type, init)),
      [type, { pointerId, clientX, clientY, pointerType: "touch", buttons: 1, bubbles: true }],
    );
  await finger("pointerdown", 1, at(64, 64));
  await finger("pointerdown", 2, at(90, 90));
  await finger("pointerup", 1, at(64, 64));
  await finger("pointerup", 2, at(90, 90));
  await expect.poll(seen).toEqual(["2 20 30", "1 64 64"]);

  // the other way around, and remembered for this game
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Tap: right click" }).click();
  await expect(page.getByRole("button", { name: "Tap: left click" })).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await isPlaying(page);
  await page.touchscreen.tap(...at(40, 50));
  await expect.poll(seen).toEqual(["2 20 30", "1 64 64", "1 40 50"]);
  await page.reload();
  await isPlaying(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Tap: left click" })).toBeVisible();
});

test("other games have no tap setting", async ({ page }) => {
  await start(page, PLAIN);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Tap:/ })).toHaveCount(0);
});

test("move controls outside a game says where it is", async ({ page }) => {
  await page.goto("/#/settings/controls");
  await page.getByRole("button", { name: /Move controls/ }).click();
  await expect(page.getByRole("dialog", { name: "Move controls" })).toContainText("open the pause menu");
});

test("play time counts while a game runs, not in the pause menu", async ({ page }) => {
  const total = () => page.evaluate(async () => (await import("/src/services/playTime.js")).playTime.total());
  await start(page, PLAIN);
  await expect.poll(total, { timeout: 8000 }).toBeGreaterThan(1500);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await page.waitForTimeout(1100);
  const paused = await total();
  await page.waitForTimeout(2500);
  expect(await total()).toBe(paused);

  await page.getByRole("button", { name: "Exit" }).click();
  await page.getByTestId("library").getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Games and saves/ }).click();
  await page.getByRole("button", { name: /^Play time/ }).last().click();
  await expect(page.locator("[data-played]")).toHaveCount(1);
});
