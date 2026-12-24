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

  // the finger would land on the dialog while it fades
  await expect(page.getByRole("button", { name: /From files/ })).toHaveCount(0);

  // a real finger, not made up events
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 190, y }] });
  const pull = async (distance) => {
    await touch("touchStart", 300);
    for (let y = 10; y <= distance; y += 10) await touch("touchMove", 300 + y);
  };
  await pull(200);
  await expect(page.getByText("Release")).toBeVisible();
  await touch("touchEnd");
  await expect(page.getByText("Refreshing")).toBeVisible();
  await expect(page.locator("[data-game]")).toHaveCount(19);
  await expect(page.getByText("1 new game")).toBeVisible();
});
