import { expect, test } from "@playwright/test";
import { zipSync } from "fflate";
import { makeCart, makeP8 } from "../helpers/carts.js";

const COUNTER = `-- counter
-- by tester
n=0 cartdata("counter_test")
function _update60() n+=1
 for b=0,5 do if btnp(b) then printh("> "..b) end end
end
function _draw() cls(n\\30%15+1) print(n,2,2,0) end`;

const file = (name, bytes) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) });
const card = (page, name) => page.locator("[data-game]").filter({ hasText: name });
const focused = (page) => page.locator("[data-focused]");

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/status of 404|ERR_|unload is not allowed/.test(m.text())) page.errors.push(m.text());
  });
  await page.goto("/");
  await expect(page.getByText("No games yet")).toBeVisible();
});
test.afterEach(({ page }) => expect(page.errors).toEqual([]));

async function add(page, files) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles(files);
}

/** The engine's window. */
const engine = (page, work, arg) =>
  page.evaluate(
    ([source, arg]) => {
      const frame = document.querySelector("iframe");
      return frame ? new Function("w", "arg", `return (${source})(w, arg)`)(frame.contentWindow, arg) : null;
    },
    [work.toString(), arg],
  );
const isPlaying = (page) =>
  expect
    .poll(() => engine(page, (w) => !!w.P8?.running && !w.P8.paused).catch(() => false), { timeout: 15_000 })
    .toBe(true);
const buttons = (page) => engine(page, (w) => w.pico8_buttons[0]);

async function startGame(page) {
  await add(page, [file("counter.p8.png", makeCart(COUNTER)), file("second.p8", makeP8(COUNTER))]);
  await card(page, "Counter").click();
  await isPlaying(page);
}

test("import, search, sort, rename, favorite, delete", async ({ page }) => {
  await add(page, [
    file("Alpha_One.p8.png", makeCart("-- a\n-- by zoe")),
    file("beta.p8", makeP8("x=1")),
    file("pack.zip", zipSync({ "pack/main.p8": makeP8('load("lv2.p8")'), "pack/lv2.p8": makeP8("x=2") })),
    file("holiday.png", Buffer.from("nope")),
  ]);
  const result = page.getByRole("dialog", { name: "Added 3 games, 1 failed" });
  await expect(result).toContainText("isn't a PICO-8 cart");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page.locator("[data-game]")).toHaveCount(3);
  await expect(card(page, "Alpha one").locator("img")).toBeVisible();

  await page.getByRole("searchbox").fill("ALPHA one");
  await expect(page.locator("[data-game]")).toHaveCount(1);
  await page.getByRole("searchbox").fill("zoe");
  await expect(page.locator("[data-game]")).toHaveCount(1);
  await page.getByRole("searchbox").fill("nothing");
  await page.getByRole("button", { name: "Show all" }).click();

  await page.getByRole("button", { name: "Recent" }).click();
  await page.getByRole("button", { name: "Name", exact: true }).click();
  await expect(page.locator("[data-game]")).toContainText(["Alpha one", "Beta", "Main"]);

  await card(page, "Beta").click({ button: "right" });
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await expect(page.getByRole("heading", { name: "Favorites" })).toBeVisible();
  await expect(page.locator("[data-game]")).toContainText(["Beta", "Alpha one", "Main"]);

  await card(page, "Main").click({ button: "right" });
  await page.getByRole("button", { name: "Rename" }).click();
  await page.locator("[role=dialog] input").fill("My Quest");
  await page.keyboard.press("Enter");
  await expect(card(page, "My Quest")).toBeVisible();

  await card(page, "My Quest").click({ button: "right" });
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("dialog", { name: "Delete My Quest?" })).toContainText("its 1 other carts");
  await page.getByRole("dialog", { name: "Delete My Quest?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("[data-game]")).toHaveCount(2);

  await page.reload();
  await expect(page.locator("[data-game]")).toContainText(["Beta", "Alpha one"]);
});

test("play, pause, save, load and leave without reloading", async ({ page }) => {
  await page.evaluate(() => (window.samePage = true));
  await startGame(page);
  await expect(page.getByTestId("loading")).toBeHidden();

  const frames = () => engine(page, (w) => w.P8.ticks());
  await page.locator('[data-control="menu"]').click({ force: true, position: { x: 30, y: 10 } });
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await page.getByRole("button", { name: "Save state" }).click();
  await expect(page.getByText("Saved in slot 1")).toBeVisible();
  await expect(page.getByTestId("pause-menu")).toBeHidden();
  await isPlaying(page);

  // touch controls still work after saving
  const o = page.locator('[data-button="o"]');
  const box = await o.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => buttons(page)).toBe(16);
  await page.mouse.up();
  await expect.poll(() => buttons(page)).toBe(0);

  const before = await frames();
  await page.waitForTimeout(1500);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Load state" }).click();
  await expect(page.locator("[data-save] img")).toBeVisible();
  await page.locator("[data-save]").click();
  await isPlaying(page);
  expect(await frames()).toBeLessThan(before + 1000);

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  // recently played comes first
  await expect(page.locator("[data-game]").first()).toContainText("Counter");
  expect(await page.evaluate(() => window.samePage)).toBe(true);

  // the autosave is offered
  await expect
    .poll(async () => {
      await card(page, "Counter").click({ button: "right" });
      await expect(page.getByRole("dialog")).toBeVisible();
      const has = await page.getByRole("button", { name: /Continue/ }).count();
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("dialog")).toBeHidden();
      return has;
    })
    .toBe(1);
  await card(page, "Counter").click({ button: "right" });
  await page.getByRole("button", { name: /Continue/ }).click();
  await isPlaying(page);
  expect(await frames()).toBeGreaterThan(1000);
});

test("switching games and playing many in a row", async ({ page }) => {
  await startGame(page);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Next game" }).click();
    await expect(page).toHaveURL(i % 2 ? /cart=counter/ : /cart=second/);
    await isPlaying(page);
    await expect(page.locator("iframe")).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
});

test("everything works with a gamepad", async ({ page }) => {
  await add(page, [file("a.p8.png", makeCart(COUNTER)), file("b.p8.png", makeCart(COUNTER))]);
  await expect(page.locator("[data-game]")).toHaveCount(2);
  await page.getByRole("button", { name: "Hide these" }).click();
  await page.evaluate(() => {
    window.pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    navigator.getGamepads = () => [window.pad];
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  // held for some frames, however slow this machine is
  const press = (button, frames = 5) =>
    page.evaluate(
      async ([button, frames]) => {
        const wait = async (n) => {
          while (n--) await new Promise((r) => requestAnimationFrame(r));
        };
        window.pad.buttons[button].pressed = true;
        await wait(frames);
        window.pad.buttons[button].pressed = false;
        await wait(4);
      },
      [button, frames],
    );
  const [A, B, Y, SELECT, START, UP, DOWN, LEFT, RIGHT] = [0, 1, 3, 8, 9, 12, 13, 14, 15];

  const pressUntil = async (text) => {
    for (let i = 0; i < 20; i++) {
      if ((await focused(page).last().textContent()).includes(text)) return;
      await press(DOWN);
    }
    throw new Error(`${text} cannot be reached`);
  };

  await press(DOWN);
  await expect(focused(page)).toHaveCount(1);
  const [first, second] = await page.locator("[data-game]").evaluateAll((l) => l.map((e) => e.dataset.game));
  for (let i = 0; i < 3; i++) await press(DOWN);
  await expect(focused(page)).toHaveAttribute("data-game", first);
  await press(RIGHT);
  await expect(focused(page)).toHaveAttribute("data-game", second);
  await press(LEFT);

  // the card menu, and closing it without starting the game
  await press(Y);
  await expect(page.getByRole("dialog")).toBeVisible();
  await press(DOWN);
  await press(B);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(focused(page)).toHaveAttribute("data-game", first);

  // settings and back, one screen per press
  for (let i = 0; i < 3; i++) await press(UP);
  await press(RIGHT);
  await press(RIGHT);
  await press(A);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.waitForTimeout(300);
  await pressUntil("Controls");
  await press(A);
  await page.waitForTimeout(300);
  await pressUntil("Keyboard");
  await press(A);
  await expect(page).toHaveURL(/settings\/input/);
  await page.waitForTimeout(300);
  await press(B);
  await expect(page).toHaveURL(/settings\/controls$/);
  await page.waitForTimeout(300);
  await press(B);
  await expect(page).toHaveURL(/settings$/);
  await page.waitForTimeout(300);
  await press(B);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await page.waitForTimeout(300);

  // straight down from the settings button is the card on the right
  for (let i = 0; i < 3; i++) await press(DOWN);
  await expect(focused(page)).toHaveAttribute("data-game", second);
  await press(LEFT);
  await expect(focused(page)).toHaveAttribute("data-game", first);
  // held for long: must start once, and not press O in the game
  await press(A, 40);
  await isPlaying(page);
  await page.evaluate(() => (window.pad.buttons[9].pressed = true));
  await expect.poll(() => buttons(page)).toBe(64);
  await page.evaluate(() => (window.pad.buttons[9].pressed = false));
  await press(START);
  await press(SELECT);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await press(B);
  await expect(page.getByTestId("pause-menu")).toBeHidden();
  await isPlaying(page);
  await press(SELECT);
  await press(UP);
  await pressUntil("Exit");
  await press(A);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
});

test("keyboard works on a fresh install and can be changed", async ({ page }) => {
  await startGame(page);
  await page.keyboard.down("KeyZ");
  await expect.poll(() => buttons(page)).toBe(16);
  await page.keyboard.up("KeyZ");
  await page.keyboard.down("ArrowLeft");
  await expect.poll(() => buttons(page)).toBe(1);
  await page.keyboard.up("ArrowLeft");
  await page.goBack();

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Controls/ }).click();
  await page.getByRole("switch", { name: /Swap O and X/ }).click();
  await page.getByRole("button", { name: /Keyboard/ }).click();
  await page.getByRole("button", { name: "Add a key for Button O" }).click();
  await page.keyboard.press("KeyX");
  await expect(page.getByRole("dialog")).toContainText("X is already used");
  await page.getByRole("button", { name: "Replace" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/settings\/controls$/);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/settings$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();

  await card(page, "Counter").click();
  await isPlaying(page);
  await page.keyboard.down("KeyX");
  await expect.poll(() => buttons(page)).toBe(16);
  await page.keyboard.up("KeyX");
});

test("moving the touch controls", async ({ page }) => {
  await startGame(page);
  // the controls come up with the game's screen
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const before = await page.locator('[data-control="dpad"]').boundingBox();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Controls/ }).click();
  await page.getByRole("button", { name: /Move controls/ }).click();
  const box = page.locator('[data-edit="dpad"]');
  await box.hover();
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 40, before.y + before.height / 2 + 50, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("slider").fill("0.8");

  // O and X one by one
  const place = (name) => page.locator(`[data-control="${name}"]`).boundingBox();
  const [o, x] = [await place("upper"), await place("lower")];
  await page.locator('[data-edit="upper"]').hover();
  await page.mouse.down();
  await page.mouse.move(o.x + o.width / 2 - 20, o.y + o.height / 2 - 60, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId("controls-editor").getByText("O", { exact: true })).toBeVisible();
  await page.getByRole("slider").fill("1.3");
  expect((await place("upper")).y).toBeLessThan(o.y - 30);
  expect((await place("upper")).width).toBeGreaterThan(o.width * 1.2);
  expect(await place("lower")).toEqual(x);
  await page.getByRole("button", { name: "Done" }).click();
  // back through the settings and the menu to the game
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
  await isPlaying(page);
  const after = await page.locator('[data-control="dpad"]').boundingBox();
  expect(after.width).toBeCloseTo(before.width * 0.8, 0);
  expect(after.y).toBeGreaterThan(before.y + 20);
  await page.reload();
  await expect(page.locator('[data-control="dpad"]')).toBeVisible();
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  expect((await page.locator('[data-control="dpad"]').boundingBox()).y).toBeCloseTo(after.y, 0);
});

test("links open games", async ({ page }) => {
  await startGame(page);
  await page.goBack();
  await page.evaluate(() => window.openLink("pocket8://play?cart=second.p8.png"));
  await isPlaying(page);
  await expect(page).toHaveURL(/cart=second/);
  // another one while a game runs
  await page.evaluate(() => window.openLink("pocket8://play?cart=counter.p8.png"));
  await expect(page).toHaveURL(/cart=counter/);
  await isPlaying(page);
  await page.evaluate(() => window.openLink("pocket8://play?cart=missing.p8.png"));
  await expect(page.getByText("not in your library")).toBeVisible();
});

test("games opened by links during a game can all be left", async ({ page }) => {
  await startGame(page);
  const link = (name) => page.evaluate((name) => window.openLink(`pocket8://play?cart=${name}.p8.png`), name);
  const leave = async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Exit" }).click();
    await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
  };
  await link("second");
  await expect(page).toHaveURL(/cart=second/);
  await isPlaying(page);
  await leave();

  // with the menu open
  await card(page, "Counter").click();
  await isPlaying(page);
  await page.keyboard.press("Escape");
  // the same link right after itself is taken for a repetition by the system
  await page.waitForTimeout(1000);
  await link("second");
  await expect(page.getByTestId("pause-menu")).toBeHidden();
  await isPlaying(page);
  await leave();

  // over a question about the game before
  await add(page, [file("broken.p8", makeP8("function _update() local a=nil+1 end"))]);
  await card(page, "Broken").click();
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
  await link("counter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await isPlaying(page);
  await expect(page).toHaveURL(/cart=counter/);
  await leave();
});

test("the test cart runs", async ({ page }) => {
  await page.getByRole("button", { name: "Try the test cart" }).click();
  await isPlaying(page);
  await expect(page).toHaveURL(/pocket8_test/);
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // it leaves nothing behind
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save state" })).toHaveCount(0);
  // longer than what is worth an automatic save
  await page.getByRole("button", { name: "Resume" }).click();
  await page.waitForTimeout(16_000);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page.getByText("No games yet")).toBeVisible();
  const files = await page.evaluate(async () => {
    const { storage } = await import("/src/services/storage.js");
    return [...(await storage.list("Carts")), ...(await storage.list("Saves"))].filter((f) => !f.isFolder).map((f) => f.name);
  });
  expect(files).toEqual([]);

  // again from the settings
  await page.getByTestId("library").getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Games and saves/ }).click();
  await page.getByRole("button", { name: /Test cart/ }).click();
  await isPlaying(page);
});

test("starter games", async ({ page }) => {
  const asked = [];
  await page.route(/lexaloffle\.com|\/bbs\//, (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "image/png",
      body: Buffer.from(makeCart(COUNTER)),
    });
  });
  const starters = page.locator("[data-starter]");
  await expect(starters).toHaveCount(9);
  await page.getByRole("button", { name: "Crimson Night by Fictionity" }).click();
  await isPlaying(page);
  expect(asked).toEqual(["https://carts.lexaloffle.com/crimson_night-7.p8.png"]);
  await page.goBack();

  // the others stay until there is a small library
  await expect(card(page, "Crimson Night")).toBeVisible();
  await expect(starters).toHaveCount(8);
  await page.getByRole("searchbox").fill("crimson");
  await expect(starters).toHaveCount(0);
  await page.getByRole("searchbox").fill("");
  await page.getByRole("button", { name: "Hide these" }).click();
  await expect(starters).toHaveCount(0);
  await page.reload();
  await expect(card(page, "Crimson Night")).toBeVisible();
  await expect(starters).toHaveCount(0);
});

test("a starter game without internet", async ({ page }) => {
  await page.route(/lexaloffle\.com|\/bbs\//, (route) => route.abort());
  await page.getByRole("button", { name: "Slimeclimb by uppercasserole" }).click();
  await expect(page.getByRole("status")).toHaveText("The cart could not be downloaded");
  await expect(page.locator("[data-starter]")).toHaveCount(9);
  page.errors.length = 0;
});

test("the icon menu continues a game", async ({ page }) => {
  await startGame(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Resume" }).click();
  // an automatic save, which needs some time to be worth it
  await page.waitForTimeout(15_500);
  await page.goBack();
  await expect(card(page, "Counter")).toBeVisible();
  await page.evaluate(() => window.openLink("pocket8://play?cart=counter.p8.png&continue=1"));
  await isPlaying(page);
  await expect(page).toHaveURL(/state=counter_auto\.state/);
});

test("backup and restore", async ({ page }) => {
  await startGame(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save state" }).click();
  await isPlaying(page);
  await page.goBack();
  await card(page, "Counter").click({ button: "right" });
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Sync and backup/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Back up everything/ }).click();
  const path = await (await download).path();

  // the page before may still be fading out
  await page.getByRole("button", { name: "Back", exact: true }).last().click();
  await page.getByRole("button", { name: /^Games and saves/ }).click();
  await page.getByRole("button", { name: /Delete all games/ }).click();
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByText("No games yet")).toBeVisible();
  await page.evaluate(async () => {
    const { storage } = await import("/src/services/storage.js");
    await storage.removeFolder("Saves");
  });
  const { readFileSync } = await import("node:fs");
  await add(page, [file("backup.zip", readFileSync(path))]);
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText(/Restored 2 carts and [12] saves?/)).toBeVisible();
  await expect(page.locator("[data-game]")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Favorites" })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Games and saves/ }).click();
  await page.getByRole("button", { name: /^Saved games/ }).click();
  await page.locator("[data-save]").first().click();
  await isPlaying(page);
});

const TWO_PLAYERS = `-- two players
function _update60() end
function _draw() cls(0)
 for p=0,7 do if btn(🅾️,p) then rectfill(p*16,0,p*16+15,15,8+p) end end
 rectfill(0,100,127,127,12)
end`;

test("playing together on two devices", async ({ page, context }) => {
  await add(page, [file("duel.p8.png", makeCart(TWO_PLAYERS.replace("🅾️", "4"))), file("counter.p8.png", makeCart(COUNTER))]);
  await card(page, "Duel").click();
  await isPlaying(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Play together: off" }).click();
  await expect(page.getByRole("button", { name: "Play together: on" })).toBeVisible();

  const guest = await context.newPage();
  guest.on("pageerror", (e) => page.errors.push(`guest: ${e.message}`));
  await guest.goto("/#/settings");
  await guest.getByRole("button", { name: /^Players/ }).click();
  await guest.getByRole("button", { name: /Join a nearby game/ }).click();
  await guest.getByRole("button", { name: /Duel/ }).click();
  await expect(guest.getByText("You are player 2")).toBeVisible();
  await expect(guest.getByTestId("guest-paused")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play together: 1 joined" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await isPlaying(page);
  await expect(guest.getByTestId("guest-paused")).toBeHidden();

  const pixel = (x, y) =>
    guest.getByTestId("guest-picture").evaluate((c, [x, y]) => [...c.getContext("2d").getImageData(x, y, 1, 1).data], [x, y]);
  await expect.poll(() => pixel(64, 110)).toEqual([41, 173, 255, 255]);

  // the guest's button is player 2, here and in the picture that comes back
  const box = await guest.locator('[data-button="o"]').boundingBox();
  await guest.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await guest.mouse.down();
  await expect.poll(() => engine(page, (w) => w.pico8_buttons.slice(0, 3))).toEqual([0, 16, 0]);
  await expect.poll(() => pixel(20, 8)).toEqual([255, 163, 0, 255]);
  await guest.mouse.up();
  await expect.poll(() => pixel(20, 8)).toEqual([0, 0, 0, 255]);

  // the room stays open when the host changes the game
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Next game" }).click();
  await expect(page).toHaveURL(/cart=counter/);
  await isPlaying(page);
  await expect.poll(async () => (await pixel(127, 127)).join()).not.toBe("41,173,255,255");

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(guest.getByText("The game is over")).toBeVisible();
  await expect(guest.getByRole("heading", { name: "Join a game" })).toBeVisible();
  await guest.close();
});

test("two players on one screen", async ({ page }) => {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Players/ }).click();
  await page.getByRole("switch", { name: "Player 1" }).click();
  await expect(page.getByRole("switch", { name: "Player 1" })).toBeChecked();
  await page.getByRole("switch", { name: "Player 2" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await startGame(page);
  await expect(page.locator("[data-control]")).toHaveCount(10);

  const masks = () => engine(page, (w) => w.pico8_buttons.slice(0, 3));
  const finger = (type, id, x, y) =>
    page.getByTestId("touch-controls").evaluate(
      (el, [type, pointerId, clientX, clientY]) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId, clientX, clientY, pointerType: "touch", bubbles: true, cancelable: true })),
      [type, id, x, y],
    );
  const middle = async (selector) => {
    const b = await page.locator(selector).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2, b.width];
  };
  // capture needs a real finger
  await page.evaluate(() => (Element.prototype.setPointerCapture = () => {}));
  const [ox, oy] = await middle('[data-control="p2.upper"]');
  const [dx, dy, size] = await middle('[data-control="dpad"]');
  await finger("pointerdown", 5, ox, oy);
  await finger("pointerdown", 6, dx + size * 0.35, dy);
  await expect.poll(masks).toEqual([2, 16, 0]);
  await finger("pointerup", 5, ox, oy);
  await finger("pointerup", 6, dx, dy);
  await expect.poll(masks).toEqual([0, 0, 0]);
});

test("rolling a thumb over O and X, without the magnifier of iOS", async ({ page }) => {
  await startGame(page);
  await page.evaluate(() => (Element.prototype.setPointerCapture = () => {}));
  const at = async (name) => {
    const b = await page.locator(`[data-control="${name}"]`).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const [o, x] = [await at("upper"), await at("lower")];
  const finger = (type, [clientX, clientY]) =>
    page.getByTestId("touch-controls").evaluate(
      (el, [type, clientX, clientY]) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX, clientY, pointerType: "touch", bubbles: true })),
      [type, clientX, clientY],
    );
  await finger("pointerdown", o);
  await expect.poll(() => buttons(page)).toBe(16);
  await finger("pointermove", [(o[0] + x[0]) / 2, (o[1] + x[1]) / 2]);
  await expect.poll(() => buttons(page)).toBe(48);
  await finger("pointermove", x);
  await expect.poll(() => buttons(page)).toBe(32);
  await finger("pointerup", x);
  // from the empty corner next to both
  await finger("pointerdown", [x[0], o[1]]);
  await expect.poll(() => buttons(page)).toBe(0);
  await finger("pointermove", o);
  await expect.poll(() => buttons(page)).toBe(16);
  await finger("pointerup", o);

  // iOS selects text unless this is prevented
  const isPrevented = ([x, y]) =>
    page.evaluate(([x, y]) => {
      const event = new Event("touchstart", { bubbles: true, cancelable: true });
      document.elementFromPoint(x, y).dispatchEvent(event);
      return event.defaultPrevented;
    }, [x, y]);
  for (const point of [o, x, await at("dpad"), await at("menu"), [150, 150]]) {
    // the picture shown while loading may still fade
    await expect.poll(() => isPrevented(point)).toBe(true);
  }
});

test("screens scroll inside, and the library stays where it was", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await add(page, Array.from({ length: 24 }, (_, i) => file(`g${i}.p8`, makeP8(COUNTER))));
  await expect(page.locator("[data-game]")).toHaveCount(24);
  const library = page.getByTestId("library");
  // the first games come in one after another
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  await library.evaluate((el) => (el.scrollTop = 400));
  const rows = () => page.locator("[data-game]").first().evaluate((el) => el.getBoundingClientRect().top);
  const before = await rows();

  // pulling down in the middle of the list only scrolls
  await library.evaluate((el) => {
    const touch = (y) => [new Touch({ identifier: 1, target: el, clientX: 100, clientY: y })];
    el.dispatchEvent(new TouchEvent("touchstart", { touches: touch(100), bubbles: true }));
    el.dispatchEvent(new TouchEvent("touchmove", { touches: touch(300), bubbles: true }));
  });
  await expect(page.getByTestId("pull-spinner")).toHaveCSS("opacity", "0");

  for (const path of ["settings", "settings/input", "settings/players", "settings/saves", "join"]) {
    await page.evaluate((path) => (location.hash = `#/${path}`), path);
    await expect(library).toBeHidden();
    const heights = await page.evaluate(() => [document.documentElement.scrollHeight, document.querySelector("main").clientHeight]);
    expect(heights, path).toEqual([500, 500]);
  }
  await page.evaluate(() => (location.hash = "#/"));
  await expect(library).toBeVisible();
  expect(await library.evaluate((el) => el.scrollTop)).toBe(400);
  await expect.poll(rows).toBe(before);
});
