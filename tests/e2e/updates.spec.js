import { expect, test } from "@playwright/test";
import { makeCart } from "../helpers/carts.js";

const program = (version) =>
  `-- tiny\ncartdata("someone_tiny")\nfunction _draw()\n cls(3) print("${version}",2,2,7)\nend`;
const CARTS = { "tiny-1": makeCart(program(1)), "tiny-2": makeCart(program(2)) };

const card = (page, name) => page.locator(`[data-game][aria-label="${name}"]`);
const toast = (page, text) => expect(page.getByText(text)).toBeVisible();

async function look(page, name) {
  await card(page, name).click({ button: "right" });
  await page.getByRole("button", { name: "Look for an update" }).click();
}

test.beforeEach(async ({ page }) => {
  page.newest = "tiny-1";
  page.isOffline = false;
  // nothing may reach the network
  await page.route(/^https:/, (route) => route.abort());
  await page.route("**/bbs/**", (route) => {
    if (page.isOffline) return route.abort();
    const lid = new URL(route.request().url()).searchParams.get("lid");
    const exact = /-\d+$/.test(lid) ? lid : page.newest;
    route.fulfill({ body: `lid:${exact || ""}\nmid:tiny\ntitle:${exact ? "Tiny Game" : ""}\nauthor:Someone\n` });
  });
  await page.route("https://carts.lexaloffle.com/*", (route) => {
    const bytes = CARTS[route.request().url().split("/").pop().replace(".p8.png", "")];
    return bytes ? route.fulfill({ body: Buffer.from(bytes) }) : route.fulfill({ status: 404 });
  });
  await page.goto("/");
  await expect(page.getByText("No games yet")).toBeVisible();
  await page.evaluate(() => window.openLink("pocket8://play?id=tiny-1"));
  await expect(page.locator("iframe")).toBeVisible();
  await page.goto("/");
  await expect(card(page, "Tiny Game")).toBeVisible();
});

test("says when a game is up to date, gone or cannot be checked", async ({ page }) => {
  await look(page, "Tiny Game");
  await toast(page, "Tiny Game is up to date");

  page.newest = null;
  await look(page, "Tiny Game");
  await toast(page, "This game is no longer on the BBS");

  page.isOffline = true;
  await look(page, "Tiny Game");
  await toast(page, "Could not check for an update");
});

test("gets the newer version next to the old one", async ({ page }) => {
  page.newest = "tiny-2";
  await look(page, "Tiny Game");
  const dialog = page.getByRole("dialog", { name: "There is a newer version" });
  await expect(dialog).toContainText("This one stays, with its saves, until you delete it.");
  await expect(dialog).toContainText("carries over");
  await dialog.getByRole("button", { name: "Get it" }).click();

  await expect(card(page, "Tiny Game")).toBeVisible();
  await expect(card(page, "Tiny Game, version 1")).toBeVisible();
  await expect(page.locator("[data-game]")).toHaveCount(2);

  await look(page, "Tiny Game, version 1");
  const have = page.getByRole("dialog", { name: "You already have the newer version" });
  await have.getByRole("button", { name: "Play" }).click();
  await expect(page).toHaveURL(/tiny-2/);
});
