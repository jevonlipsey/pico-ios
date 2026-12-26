import { expect, test } from "@playwright/test";
import { makeP8 } from "../helpers/carts.js";

const cart = Buffer.from(makeP8("function _draw() cls(1) end"));

test("pulling down looks for new games", async ({ page }) => {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles(Array.from({ length: 18 }, (_, i) => ({ name: `g${i}.p8`, mimeType: "text/plain", buffer: cart })));
  await expect(page.locator("[data-game]")).toHaveCount(18);
  // a file that arrived without the app noticing
  await page.evaluate(async () => {
    const { storage } = await import("/src/services/storage.js");
    await storage.writeBytes("Carts/new one.p8.png", await storage.readBytes("Carts/g1.p8.png"));
  });

  // the finger would land on what still fades out
  await expect(page.getByRole("button", { name: /From files/ })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);

  // a real finger, not made up events
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 190, y }] });
  const pull = async (distance) => {
    await touch("touchStart", 300);
    for (let y = 10; y <= distance; y += 10) await touch("touchMove", 300 + y);
  };
  const spinner = page.getByTestId("pull-spinner");
  const top = () => page.getByRole("heading", { name: "Library" }).evaluate((el) => el.getBoundingClientRect().top);
  const atRest = await top();

  // not far enough: goes back, and nothing is read
  await pull(60);
  await expect(spinner).toHaveAttribute("data-state", "pulling");
  await touch("touchEnd");
  await expect.poll(top).toBe(atRest);
  await expect(page.locator("[data-game]")).toHaveCount(18);

  await pull(200);
  await expect(spinner).toHaveAttribute("data-state", "ready");
  await touch("touchEnd");
  await expect(spinner).toHaveAttribute("data-state", "refreshing");
  await expect(page.locator("[data-game]")).toHaveCount(19);
  // the message would cover the ring while it closes
  await expect(page.getByText("1 new game")).toHaveCount(0);
  await expect(page.getByText("1 new game")).toBeVisible();
  await expect(spinner).toHaveAttribute("data-state", "idle");
  await expect.poll(top).toBe(atRest);
});

test("the list follows the finger evenly, without drawing the cards again", async ({ page }) => {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: /From files/ }).click();
  await (await chooser).setFiles([{ name: "a.p8", mimeType: "text/plain", buffer: cart }]);
  await expect(page.getByRole("button", { name: /From files/ })).toHaveCount(0);
  await expect(page.locator("[data-game]")).toHaveCount(1);
  // the new card has come in, and its picture
  await expect(page.locator("[data-game] img")).toHaveClass(/opacity-90/);
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.evaluate(() => {
    window.drawn = 0;
    new MutationObserver((list) => (window.drawn += list.length)).observe(document.querySelector("[data-game]").parentElement, {
      subtree: true, childList: true, attributes: true, characterData: true,
    });
  });
  const top = () => page.getByRole("heading", { name: "Library" }).evaluate((el) => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(el.getBoundingClientRect().top))),
  ));
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 190, y }] });
  await touch("touchStart", 300);
  const places = [await top()];
  for (let y = 315; y <= 600; y += 15) {
    await touch("touchMove", y);
    places.push(await top());
  }
  const steps = places.slice(1).map((place, i) => place - places[i]);
  expect(Math.max(...steps)).toBeLessThan(9); // no jump at the start
  expect(steps.at(-1)).toBeGreaterThan(2); // and no wall at the end
  expect(await page.evaluate(() => window.drawn)).toBe(0);
  await touch("touchEnd");
});
