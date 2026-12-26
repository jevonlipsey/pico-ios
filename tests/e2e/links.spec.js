import { expect, test } from "@playwright/test";
import { makeCart, makeRom, makeScript } from "../helpers/carts.js";

const ITCH = "https://author.itch.io/tiny-game";
const FRAME = "https://html-classic.itch.zone/html/1/index.html";
const program = (name) => `-- ${name}\nfunction _draw()\n cls(3) print("${name}",2,2,7)\nend`;

// a 1x1 red picture
const PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/8/wHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);

const PAGES = {
  [ITCH]: `<meta property="og:image" content="https://img.itch.zone/cover.png">
    <title>Tiny Game by Someone</title><iframe src="${FRAME}"></iframe>`,
  [FRAME]: '<script src="index.js"></script>',
  "https://html-classic.itch.zone/html/1/index.js": makeScript({ "tiny.p8": makeRom(program("tiny")) }),
  "https://img.itch.zone/cover.png": PICTURE,
  "https://example.com/game": '<script src="g.js"></script>',
  "https://example.com/g.js": makeScript({ "g.p8": makeRom(program("other")) }),
  "https://example.com/none": "<title>No game here</title>",
};

const card = (page, name) => page.locator("[data-game]").filter({ hasText: name });
const open = (page, link) => page.evaluate((link) => window.openLink(link), link);
const linkFor = (address) => `pocket8://play?url=${encodeURIComponent(address)}`;

test.beforeEach(async ({ page }) => {
  page.asked = [];
  // nothing may reach the network
  await page.route(/^https:/, (route) => route.abort());
  await page.route("**/__web?url=*", (route) => {
    const address = new URL(route.request().url()).searchParams.get("url");
    page.asked.push(address);
    if (address in PAGES) return route.fulfill({ body: PAGES[address], contentType: "application/octet-stream" });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/");
  await expect(page.getByText("No games yet")).toBeVisible();
});

async function leaveGame(page) {
  await expect(page.locator("iframe")).toBeVisible();
  await page.goto("/");
}

test("a link to an itch page plays its game, and only downloads it once", async ({ page }) => {
  await open(page, linkFor(ITCH));
  await leaveGame(page);
  await expect(card(page, "Tiny Game")).toBeVisible();
  const asked = page.asked.length;
  await open(page, linkFor(ITCH));
  await leaveGame(page);
  expect(page.asked).toHaveLength(asked);
  await expect(page.locator("[data-game]")).toHaveCount(1);

  await card(page, "Tiny Game").click({ button: "right" });
  await page.evaluate(() => (window.open = (url) => (window.opened = url)));
  await page.getByRole("button", { name: "Open game page" }).click();
  expect(await page.evaluate(() => window.opened)).toBe(ITCH);
});

test("the page of a game can be opened while playing it", async ({ page }) => {
  await open(page, linkFor(ITCH));
  await expect(page.getByTestId("loading")).toBeHidden();
  await expect(page.locator("iframe")).toBeVisible();
  await expect(async () => {
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pause-menu")).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.getByRole("button", { name: "More" }).click();
  await page.evaluate(() => (window.open = (url) => (window.opened = url)));
  await page.getByRole("button", { name: "Open game page" }).click();
  expect(await page.evaluate(() => window.opened)).toBe(ITCH);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
});

test("a link to an unknown site asks first", async ({ page }) => {
  open(page, linkFor("https://example.com/game"));
  const question = page.getByRole("dialog", { name: "Get a game from example.com?" });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Cancel" }).click();
  expect(page.asked).toEqual([]);

  await page.waitForTimeout(1100); // the same link twice in a row counts once
  open(page, linkFor("https://example.com/game"));
  await question.getByRole("button", { name: "Get" }).click();
  await leaveGame(page);
  await expect(card(page, "Game")).toBeVisible();
});

test("a dropped address works, and a page without a game says so", async ({ page }) => {
  const drop = (data, files = []) =>
    page.evaluate(
      ([data, files]) => {
        const transfer = new DataTransfer();
        for (const [type, value] of Object.entries(data)) transfer.setData(type, value);
        for (const [name, bytes] of files) transfer.items.add(new File([new Uint8Array(bytes)], name));
        document
          .querySelector('[data-testid="library"]')
          .dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
      },
      [data, files.map(([name, bytes]) => [name, Array.from(bytes)])],
    );
  await drop({ "text/uri-list": "https://example.com/none" });
  await expect(page.getByRole("dialog", { name: "This game could not be added" })).toContainText("no PICO-8 game");
  await page.getByRole("button", { name: "OK", exact: true }).click();

  await drop({ "text/uri-list": ITCH });
  await expect(card(page, "Tiny Game")).toBeVisible();

  // Safari gives every dragged picture the same name
  await drop({}, [["PNG image.png", makeCart(program("first"))]]);
  await expect(card(page, "First")).toBeVisible();
  await drop({}, [["PNG image.png", makeCart(program("second"))]]);
  await expect(card(page, "Second")).toBeVisible();
  await expect(page.locator("[data-game]")).toHaveCount(3);
});

test("adding games offers itch.io", async ({ page }) => {
  await page.evaluate(() => (window.open = (url) => (window.opened = url)));
  await page.getByRole("button", { name: "Add games" }).first().click();
  await page.getByRole("button", { name: "Browse itch.io" }).click();
  expect(await page.evaluate(() => window.opened)).toBe("https://itch.io/games/free/made-with-pico-8");
});

test("a pasted list adds the chosen games, and says what failed", async ({ page }) => {
  const GONE = "https://author.itch.io/gone";
  const drop = (text) =>
    page.getByTestId("library").evaluate((library, text) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", text);
      library.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
    }, text);
  // the last one is no game, and not offered
  const list = `Tiny Game ${ITCH}\nGone Game ${GONE}\nread https://example.com/article`;
  await drop(list);
  const dialog = page.getByRole("dialog", { name: "Add games from a list" });
  await expect(dialog.getByRole("checkbox")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Add 2 games" }).click();
  await expect(dialog.getByText("Added 1 game, 1 failed")).toBeVisible({ timeout: 20000 });
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, "Tiny Game")).toBeVisible();

  await drop(list);
  await expect(dialog.getByText("In library")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
