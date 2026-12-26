import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

/* "Trackpad" as the mouse control of a game: a pad, click buttons and a gamepad. */

const cart = (name, lua) => ({ name, mimeType: "text/plain", buffer: Buffer.from(makeP8(lua)) });
// says where the mouse is and what is held, whenever that changes. draws no cursor
const MOUSE = `poke(0x5f2d,1) l="" function _update60()
 local s=stat(32).." "..stat(33).." "..stat(34)
 if(s~=l) l=s printh("> "..s)
end function _draw() cls(1) end`;
// the same, with a cursor of its own
const CURSOR = MOUSE.replace("cls(1)", "cls(1) pset(stat(32),stat(33),8)");
const PLAIN = "function _draw() cls(2) end";

const engine = (page, work) =>
  page.evaluate((source) => {
    const frame = document.querySelector("iframe");
    return frame ? new Function("w", `return (${source})(w)`)(frame.contentWindow) : null;
  }, work.toString());
const isPlaying = (page) =>
  expect.poll(() => engine(page, (w) => !!w.P8?.running && !w.P8.paused).catch(() => false), { timeout: 15_000 }).toBe(true);

/** Keeps what the cart says in window.seen, also for later runs of it. */
const listen = (page) =>
  page.evaluate(() => {
    window.seen ||= [];
    const { host } = document.querySelector("iframe").contentWindow.P8;
    host.onPrint = (text) => text.startsWith("> ") && window.seen.push(text.slice(2).split(" ").map(Number));
  });

async function start(page, files) {
  await page.addInitScript(() => {
    const capture = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = function (id) {
      try {
        capture.call(this, id);
      } catch {
        // a finger of a test
      }
    };
  });
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles(files);
}

async function play(page, name) {
  await page.locator("[data-game]").filter({ hasText: name }).click();
  await isPlaying(page);
  await expect(page.getByTestId("loading")).toHaveCount(0);
  await listen(page);
}

const menu = (page) => page.keyboard.press("Escape");
const resume = async (page) => {
  await page.getByRole("button", { name: "Resume" }).click();
  await isPlaying(page);
};
const useTrackpad = async (page) => {
  await menu(page);
  await page.getByRole("button", { name: "Mouse: tap" }).click();
  await resume(page);
  await expect(control(page, "pad")).toBeVisible();
  // they may still be coming up, and tests measure where they are
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
};

async function setup(page, files = [cart("mouse.p8", MOUSE)]) {
  await start(page, files);
  await play(page, "Mouse");
  await useTrackpad(page);
}

const control = (page, name) => page.locator(`[data-control="${name}"]`);
const last = (page) => page.evaluate(() => window.seen.at(-1));
const mouse = (page) => engine(page, (w) => w.pico8_mouse);
const middle = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
};

/*
 * A finger of a touch screen, one of several: it stays with what it landed on.
 * These are events made here, for which there is no pointer to capture.
 */
const finger = (page, type, pointerId, [clientX, clientY]) =>
  page.evaluate(
    ([type, init]) => {
      window.fingers ||= {};
      if (type === "pointerdown") window.fingers[init.pointerId] = document.elementFromPoint(init.clientX, init.clientY);
      window.fingers[init.pointerId].dispatchEvent(new PointerEvent(type, init));
    },
    [type, { pointerId, clientX, clientY, pointerType: "touch", buttons: 1, bubbles: true }],
  );
const touch = async (page, id, at) => {
  await finger(page, "pointerdown", id, at);
  return {
    async move(to) {
      at = to;
      await finger(page, "pointermove", id, at);
    },
    async by(dx, dy, steps = 6) {
      const [x, y] = at;
      for (let i = 1; i <= steps; i++) {
        await this.move([x + (dx * i) / steps, y + (dy * i) / steps]);
        await page.waitForTimeout(16);
      }
    },
    up: () => finger(page, "pointerup", id, at),
    /** The system takes it away. */
    cancel: () => finger(page, "pointercancel", id, at),
  };
};
const tap = async (page, at, id = 90) => (await touch(page, id, at)).up();
const clicks = (page) => page.evaluate(() => window.seen.map((s) => s[2]).filter((b, i, all) => b !== all[i - 1]));

test("moving: relative, to a single pixel and to every edge", async ({ page }) => {
  await setup(page);
  const pad = await middle(control(page, "pad"));
  let thumb = await touch(page, 1, pad);
  await expect.poll(() => mouse(page)).toEqual([64, 64, 0]);
  // a slow finger, 7 pixels: one of the cart
  for (let i = 1; i <= 7; i++) {
    await thumb.move([pad[0] + i, pad[1]]);
    await page.waitForTimeout(30);
  }
  await expect.poll(() => mouse(page)).toEqual([65, 64, 0]);
  await thumb.up();
  // lifting and putting it down somewhere else moves nothing
  thumb = await touch(page, 1, [pad[0] - 50, pad[1] - 50]);
  await thumb.up();
  await expect.poll(async () => (await mouse(page)).slice(0, 2)).toEqual([65, 64]);
  for (const [dx, dy, x, y] of [[1, 1, 127, 127], [-1, -1, 0, 0], [1, -1, 127, 0], [-1, 1, 0, 127]]) {
    thumb = await touch(page, 1, pad);
    await thumb.by(dx * 300, dy * 300, 5);
    await expect.poll(async () => (await mouse(page)).slice(0, 2)).toEqual([x, y]);
    await thumb.up();
  }
  // the picture is more of the pad
  const stage = await middle(page.getByTestId("stage"));
  thumb = await touch(page, 2, [stage[0] + 100, stage[1]]);
  await expect.poll(async () => (await mouse(page)).slice(0, 2)).toEqual([0, 127]);
  await thumb.by(40, -40);
  await thumb.up();
  const [x, y] = await mouse(page);
  expect(x).toBeGreaterThan(4);
  expect(y).toBeLessThan(123);
});

test("clicks: tap, two fingers, tap and hold, and the buttons while the other thumb moves", async ({ page }) => {
  await setup(page);
  const pad = await middle(control(page, "pad"));
  const reset = () => page.evaluate(() => (window.seen = [[64, 64, 0]]));

  await reset();
  await tap(page, pad);
  await expect.poll(() => clicks(page)).toEqual([0, 1, 0]);

  await page.waitForTimeout(400);
  await reset();
  const first = await touch(page, 1, pad);
  const second = await touch(page, 2, [pad[0] + 30, pad[1]]);
  await first.up();
  await second.up();
  await expect.poll(() => clicks(page)).toEqual([0, 2, 0]);

  // tap, then hold and move: a drag
  await page.waitForTimeout(400);
  await reset();
  await tap(page, pad);
  const drag = await touch(page, 1, pad);
  await drag.by(50, 0, 12);
  await expect.poll(async () => (await mouse(page))[2]).toBe(1);
  const x = (await mouse(page))[0];
  expect(x).toBeGreaterThan(66);
  await drag.up();
  await expect.poll(() => mouse(page)).toEqual([x, 64, 0]);
  // the tap was one click, and the drag another
  await expect.poll(() => clicks(page)).toEqual([0, 1, 0, 1, 0]);

  for (const [name, bit] of [["clickleft", 1], ["clickright", 2]]) {
    await reset();
    const holding = await touch(page, 3, await middle(control(page, name)));
    await expect(control(page, name)).toHaveAttribute("data-held", "");
    const thumb = await touch(page, 1, pad);
    await thumb.by(-30, 20);
    await expect.poll(async () => (await last(page))[2]).toBe(bit);
    expect((await last(page))[0]).toBeLessThan(x);
    // the thumb on the pad can be lifted and put down again, the button stays
    await thumb.up();
    await page.waitForTimeout(200);
    expect((await mouse(page))[2]).toBe(bit);
    const again = await touch(page, 1, pad);
    await again.by(-20, 0);
    expect((await last(page))[2]).toBe(bit);
    await again.up();
    expect((await mouse(page))[2]).toBe(bit);
    await holding.up();
    await expect.poll(async () => (await mouse(page))[2]).toBe(0);
    await page.waitForTimeout(400);
  }
});

test("nothing stays held: the menu, turning the screen, leaving, a finger taken away", async ({ page }) => {
  await setup(page);
  const held = async () => (await mouse(page))[2];
  const hold = async (id) => touch(page, id, await middle(control(page, "clickleft")));

  await hold(1);
  await expect.poll(async () => (await last(page))?.[2]).toBe(1);
  await menu(page);
  await expect.poll(held).toBe(0);
  await resume(page);
  // what the cart itself reads with stat(34)
  await expect.poll(async () => (await last(page))[2]).toBe(0);
  await expect(control(page, "clickleft")).not.toHaveAttribute("data-held", "");

  await hold(2);
  await expect.poll(held).toBe(1);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(held).toBe(0);
  await expect(control(page, "pad")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 664 });
  await expect(control(page, "pad")).toBeVisible();

  await page.waitForTimeout(300);
  await hold(3);
  await expect.poll(held).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect.poll(held).toBe(0);

  await page.waitForTimeout(300);
  await hold(6);
  await expect.poll(held).toBe(1);
  const hide = (hidden) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await hide(true);
  await expect.poll(held).toBe(0);
  await hide(false);
  await isPlaying(page);
  await expect.poll(async () => (await last(page))[2]).toBe(0);

  await page.waitForTimeout(300);
  const taken = await hold(4);
  await expect.poll(held).toBe(1);
  await taken.cancel();
  await expect.poll(held).toBe(0);

  // a drag too
  const pad = await middle(control(page, "pad"));
  await tap(page, pad);
  const drag = await touch(page, 5, pad);
  await drag.by(30, 0, 12);
  await expect.poll(held).toBe(1);
  await menu(page);
  await expect.poll(held).toBe(0);
  await drag.up();
});

test("the switch goes back to the normal buttons and here again, when held", async ({ page }) => {
  await setup(page);
  const at = await middle(control(page, "switch"));
  await expect(control(page, "switch")).toContainText("BUTTONS");
  await expect(control(page, "dpad")).toHaveCount(0);
  // a touch is not enough
  await tap(page, at);
  await page.waitForTimeout(500);
  await expect(control(page, "pad")).toBeVisible();

  let thumb = await touch(page, 1, at);
  await expect(control(page, "dpad")).toBeVisible();
  await thumb.up();
  await expect(control(page, "pad")).toHaveCount(0);
  await expect(control(page, "switch")).toContainText("MOUSE");
  // at the same place, and the buttons work
  expect(await middle(control(page, "switch"))).toEqual(at);
  const o = await touch(page, 2, await middle(control(page, "upper")));
  await expect.poll(() => engine(page, (w) => w.pico8_buttons[0])).toBe(16);
  await o.up();
  // and the picture is tapped like before
  const stage = await page.getByTestId("stage").boundingBox();
  await page.evaluate(() => (window.seen = []));
  await page.touchscreen.tap(stage.x + stage.width / 4, stage.y + stage.height / 4);
  await expect.poll(() => clicks(page)).toEqual([0, 1, 0]);
  expect(await mouse(page)).toEqual([32, 32, 0]);

  thumb = await touch(page, 1, at);
  await expect(control(page, "pad")).toBeVisible();
  await thumb.up();
  expect(await mouse(page)).toEqual([32, 32, 0]);
});

test("saved for each game, only for games that read the mouse", async ({ page }) => {
  await start(page, [cart("mouse.p8", MOUSE), cart("cursor.p8", CURSOR), cart("plain.p8", PLAIN)]);
  await play(page, "Mouse");
  await useTrackpad(page);
  await expect(page.getByText("Tap to click, two fingers for right click")).toBeVisible();
  // no cursor in the cart, so ours
  await expect(page.getByTestId("mouse-cursor")).toBeVisible();
  await menu(page);
  await expect(page.getByTestId("mouse-cursor")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Tap:/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Controls/ }).click();
  await page.getByRole("switch", { name: /Show cursor/ }).click();
  await page.getByRole("slider", { name: "Trackpad speed" }).fill("2");
  await expect(page.getByRole("button", { name: /Mouse control/ })).toContainText("Trackpad");
  await menu(page);
  await menu(page);
  await resume(page);
  await expect(page.getByTestId("mouse-cursor")).toHaveCount(0);

  for (const name of ["Cursor", "Plain"]) {
    await menu(page);
    await page.getByRole("button", { name: "Exit" }).click();
    await play(page, name);
    await expect(control(page, "dpad")).toBeVisible();
    await expect(control(page, "switch")).toHaveCount(0);
    if (name === "Plain") {
      await menu(page);
      await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Mouse/ })).toHaveCount(0);
    } else {
      await useTrackpad(page);
      await expect(page.getByTestId("mouse-cursor")).toHaveCount(0);
    }
  }
  await page.reload();
  await page.goto("/");
  await play(page, "Mouse");
  await expect(control(page, "pad")).toBeVisible();
  await expect(page.getByTestId("mouse-cursor")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("pico_trackpad_speed"))).toBe("2");
});

test("moved controls are kept apart, and Reset only undoes what is shown", async ({ page }) => {
  // a layout from before
  const old = JSON.stringify({ portrait: { dpad: { x: 0.3, y: 0.55 }, start: { x: 0.7, y: 0.9 } }, landscape: {} });
  await page.addInitScript((old) => {
    if (sessionStorage.getItem("once")) return;
    sessionStorage.setItem("once", "1");
    localStorage.setItem("pico_controls", old);
  }, old);
  await setup(page);
  const stored = () => page.evaluate(() => [localStorage.getItem("pico_controls"), localStorage.getItem("pico_trackpad_controls")]);
  const edit = async () => {
    await menu(page);
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: /^Controls/ }).click();
    await page.getByRole("button", { name: /Move controls/ }).click();
  };
  const drag = async (name, dx, dy) => {
    const from = await middle(page.locator(`[data-edit="${name}"]`));
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + dx, from[1] + dy, { steps: 4 });
    await page.mouse.up();
  };
  const before = await middle(control(page, "pad"));
  await edit();
  await expect(page.locator('[data-edit="dpad"]')).toHaveCount(0);
  await drag("pad", 30, -10);
  await drag("start", 0, -30);
  let [usual, pad] = await stored();
  expect(usual).toBe(old);
  expect(Object.keys(JSON.parse(pad).portrait).sort()).toEqual(["pad", "start"]);
  expect((await middle(control(page, "pad")))[0]).toBeCloseTo(before[0] + 30, -1);

  await page.getByRole("button", { name: "Reset", exact: true }).click();
  [usual, pad] = await stored();
  expect(usual).toBe(old);
  expect(JSON.parse(pad).portrait).toEqual({});
  // it glides there
  await expect.poll(() => middle(control(page, "pad"))).toEqual(before);
  await drag("pad", 30, -10);
  await page.getByRole("button", { name: "Done" }).click();
  await menu(page);
  await menu(page);
  await resume(page);

  // with the normal buttons back, Reset is about those
  const change = await touch(page, 1, await middle(control(page, "switch")));
  await expect(control(page, "dpad")).toBeVisible();
  await change.up();
  await edit();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  [usual, pad] = await stored();
  expect(JSON.parse(usual).portrait).toEqual({});
  expect(Object.keys(JSON.parse(pad).portrait)).toEqual(["pad"]);
});

test.describe("with a gamepad", () => {
  const connect = (page) =>
    page.evaluate(() => {
      window.pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
      navigator.getGamepads = () => [window.pad];
      window.dispatchEvent(new Event("gamepadconnected"));
    });
  const stick = (page, x, y) => page.evaluate(([x, y]) => window.pad.axes.splice(2, 2, x, y), [x, y]);
  const button = (page, index, pressed) => page.evaluate(([i, p]) => (window.pad.buttons[i].pressed = p), [index, pressed]);
  const [L1, R1, R2] = [4, 5, 7];

  test("the right stick moves, R1 and L1 click, also with Tap", async ({ page }) => {
    await start(page, [cart("mouse.p8", MOUSE)]);
    await play(page, "Mouse");
    await connect(page);
    await stick(page, 1, 0);
    await expect.poll(() => mouse(page)).toEqual([127, 64, 0]);
    await stick(page, 0, 1);
    await expect.poll(() => mouse(page)).toEqual([127, 127, 0]);
    await stick(page, -1, -1);
    await expect.poll(() => mouse(page)).toEqual([0, 0, 0]);
    await stick(page, 0, 0);
    await expect(page.getByTestId("mouse-cursor")).toBeVisible();
    await button(page, R1, true);
    await expect.poll(() => mouse(page)).toEqual([0, 0, 1]);
    await button(page, L1, true);
    await expect.poll(() => mouse(page)).toEqual([0, 0, 3]);
    await button(page, R1, false);
    await button(page, L1, false);
    await expect.poll(() => mouse(page)).toEqual([0, 0, 0]);

    // held into the menu, it does not count on the way back
    await button(page, R1, true);
    await expect.poll(async () => (await mouse(page))[2]).toBe(1);
    await menu(page);
    await expect.poll(async () => (await mouse(page))[2]).toBe(0);
    await resume(page);
    await page.waitForTimeout(200);
    expect((await mouse(page))[2]).toBe(0);
    await button(page, R1, false);

    // R2 still fast forwards
    await button(page, R2, true);
    await expect.poll(() => engine(page, (w) => w.P8.speed)).toBeGreaterThan(1);
    await button(page, R2, false);
    await expect.poll(() => engine(page, (w) => w.P8.speed)).toBe(1);
  });

  test("other games do not notice the right stick", async ({ page }) => {
    await start(page, [cart("plain.p8", PLAIN)]);
    await play(page, "Plain");
    await connect(page);
    await stick(page, 1, 1);
    await button(page, R1, true);
    await page.waitForTimeout(200);
    expect(await mouse(page)).toEqual([]);
    // the touch controls stay, as before
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(control(page, "dpad")).toBeVisible();
  });
});
