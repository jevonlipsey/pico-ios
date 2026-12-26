/*
 * Turns the address of a game into what the library can store: the carts of a
 * web export, a cart file, or the id of a BBS cart.
 */
import { labelFromImage } from "../cart/picture";
import { CartError } from "../cart/rom";
import { cartOfBbsPage, cartsInScript, framesOfPage, NO_GAME, pageInfo, scriptsOfPage } from "../cart/webExport";
import { get, getPage } from "./request";
import { webAddress } from "./webAddress";

const MAX_FILE = 32 * 1024 * 1024;

const nameIn = (url) => {
  const last = url.pathname.split("/").filter(Boolean).pop() || "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/** A file on GitHub is shown in a page, its bytes are elsewhere. */
export function directAddress(url) {
  const blob = url.hostname === "github.com" && /^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/.exec(url.pathname);
  return blob ? new URL(`https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}`) : url;
}

async function load(address, type) {
  if (!webAddress(address)) throw new CartError("This address can't be opened.");
  const page = await getPage(address, type);
  // a redirect must not lead where a link could not
  if (!webAddress(page.url)) throw new CartError("This address can't be opened.");
  if (page.data.length > MAX_FILE) throw new CartError("This game is too large.");
  return page;
}

/** The carts of the first script of this page that has any. */
async function exportIn(html, pageUrl) {
  for (const script of scriptsOfPage(html, pageUrl)) {
    if (!webAddress(script)) continue;
    let text;
    try {
      text = (await load(script)).data;
    } catch (e) {
      console.warn("[web] could not read", script, e);
      continue;
    }
    const carts = cartsInScript(text);
    if (carts.length) return carts;
  }
  return [];
}

async function exportOf(page) {
  const here = await exportIn(page.data, page.url);
  if (here.length) return here;
  // the game is often in a frame. one level only
  for (const address of framesOfPage(page.data, page.url)) {
    if (!webAddress(address)) continue;
    const frame = await load(address).catch((e) => console.warn("[web] could not read", address, e));
    if (!frame) continue;
    const carts = await exportIn(frame.data, frame.url);
    if (carts.length) return carts;
  }
  return [];
}

/** The picture of a page as a cart label, if it can be had. */
async function labelOf(address) {
  if (!webAddress(address)) return undefined;
  try {
    return await labelFromImage(await get(address, "bytes"));
  } catch (e) {
    console.warn("[web] no picture", e);
    return undefined;
  }
}

/**
 * @param {string} address a public https address
 * @returns {Promise<{bbsId: string} | {files: {name, bytes}[]} |
 *   {carts: {name, rom}[], title: string, author: string, label?: Uint8Array}>}
 */
export async function fetchGame(address) {
  let url = webAddress(address);
  if (!url) throw new CartError("This address can't be opened.");

  if (/(^|\.)lexaloffle\.com$/.test(url.hostname) && /^\/bbs\/?$/.test(url.pathname)) {
    const id = cartOfBbsPage((await load(url.href)).data);
    if (!id) throw new CartError("This BBS page has no cart.");
    return { bbsId: id };
  }

  url = directAddress(url);
  if (/\.(p8|p8\.png|zip)$/i.test(url.pathname)) {
    const { data } = await load(url.href, "bytes");
    return { files: [{ name: nameIn(url), bytes: data }] };
  }
  if (/\.js$/i.test(url.pathname)) {
    const carts = cartsInScript((await load(url.href)).data);
    if (!carts.length) throw new CartError("This script is no PICO-8 game.");
    return { carts, title: "", author: "" };
  }

  const page = await load(url.href);
  const carts = await exportOf(page);
  if (!carts.length) throw new CartError(NO_GAME);
  const { title, author, picture } = pageInfo(page.data, page.url);
  return { carts, title, author, label: await labelOf(picture) };
}
