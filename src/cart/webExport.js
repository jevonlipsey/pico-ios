/*
 * Gets PICO-8 games out of web pages: the script a web export consists of, the
 * pages that show one, and pages of the BBS. Everything comes from strangers,
 * so it is only searched and parsed, never run, and every size has a limit.
 */
import { CartError, ROM_SIZE } from "./rom";

const MAX_PAGE = 4 * 1024 * 1024;
export const MAX_SCRIPT = 16 * 1024 * 1024;
const MAX_CARTS = 64;
const MAX_CANDIDATES = 5;
// found next to games, but never one
const NOT_GAMES = /(^|\/)(htmlgame|webcontroller|pico8gamepad)\.js$/i;

export const NO_GAME =
  "This page has no PICO-8 game that plays in the browser. Download the cart there and add the file.";

/** The text of `var name=[...]`, or null. */
function arrayIn(text, name) {
  const start = new RegExp(`\\b${name}\\s{0,8}=\\s{0,8}\\[`).exec(text);
  if (!start) return null;
  const from = start.index + start[0].length;
  const to = text.indexOf("]", from);
  return to < 0 ? null : text.slice(from, to);
}

/** A cart's file name as PICO-8 would look for it, without any folder. */
function cartName(text) {
  const name = text.split("/").pop().toLowerCase().replace(/[\\:*?"<>|\p{Cc}]/gu, "_");
  return name.replace(/^\.+/, "").slice(0, 80);
}

/**
 * The carts in the script of a web export, the one that starts first. Gives an
 * empty list for any other script.
 *
 * @returns {{name: string, rom: Uint8Array}[]}
 */
export function cartsInScript(text) {
  if (text.length > MAX_SCRIPT) throw new CartError("This game is too large.");
  const names = arrayIn(text, "_cartname");
  const data = arrayIn(text, "_cartdat");
  if (names === null || data === null) return [];

  const list = [...names.slice(0, 8000).matchAll(/(["'`])([^"'`\n]{1,200})\1/g)].map((m) => cartName(m[2]));
  if (!list.length || list.length > MAX_CARTS) return [];

  const bytes = new Uint8Array(list.length * ROM_SIZE);
  let count = 0;
  let value = -1;
  for (let i = 0; i <= data.length && count < bytes.length; i++) {
    const c = i < data.length ? data.charCodeAt(i) : 44;
    if (c >= 48 && c <= 57) {
      value = Math.max(value, 0) * 10 + c - 48;
      if (value > 255) return [];
    } else if (c === 44) {
      if (value >= 0) bytes[count++] = value;
      value = -1;
    } else if (c !== 32 && c !== 10 && c !== 13 && c !== 9) {
      return [];
    }
  }
  if (count < bytes.length) return [];

  const seen = new Set();
  return list.flatMap((name, i) => {
    if (!name || seen.has(name)) return [];
    seen.add(name);
    return [{ name, rom: bytes.subarray(i * ROM_SIZE, (i + 1) * ROM_SIZE) }];
  });
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decodeEntities = (text) =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (all, code) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? all;
    const point = parseInt(code.slice(code[1] === "x" || code[1] === "X" ? 2 : 1), /#x/i.test(code) ? 16 : 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : all;
  });

function resolve(address, base) {
  try {
    return new URL(decodeEntities(address), base);
  } catch {
    return null;
  }
}

const unique = (list) => [...new Set(list)].slice(0, MAX_CANDIDATES);

/** Scripts of a page that could be its game, from the same site. */
export function scriptsOfPage(html, pageUrl) {
  const page = html.slice(0, MAX_PAGE);
  const found = [
    ...page.matchAll(/<script\b[^<>]{0,500}?\ssrc\s{0,8}=\s{0,8}["']?([^"'<>\s]{1,500})/gi),
    ...page.matchAll(/\.src\s{0,8}=\s{0,8}["']([^"'<>\s]{1,500})["']/g),
  ].flatMap(([, src]) => {
    const url = resolve(src, pageUrl);
    if (!url || url.origin !== new URL(pageUrl).origin) return [];
    return /\.js$/i.test(url.pathname) && !NOT_GAMES.test(url.pathname) ? [url.href] : [];
  });
  return unique(found);
}

/**
 * The pages shown inside this one that could have the game. itch.io shows its
 * games from itch.zone, so only those count there.
 */
export function framesOfPage(html, pageUrl) {
  // itch keeps the frame of a game that waits for a click escaped in an attribute
  const page = decodeEntities(html.slice(0, MAX_PAGE));
  if (/(^|\.)itch\.io$/.test(new URL(pageUrl).hostname)) {
    const found = page.match(/https:\/\/(?:html-classic|html)\.itch\.zone\/html\/[^"'<>\s\\]{1,500}/g);
    return unique(found || []);
  }
  const frames = page.matchAll(/<iframe\b[^<>]{0,1000}?\ssrc\s{0,8}=\s{0,8}["']?([^"'<>\s]{1,500})/gi);
  return unique(
    [...frames].flatMap(([, src]) => {
      const url = resolve(src, pageUrl);
      return url?.protocol === "https:" ? [url.href] : [];
    }),
  );
}

function meta(page, key) {
  for (const [tag] of page.matchAll(/<meta\b[^<>]{0,2000}>/gi)) {
    if (!new RegExp(`\\s(property|name)\\s{0,8}=\\s{0,8}["']${key}["']`, "i").test(tag)) continue;
    const content = /\scontent\s{0,8}=\s{0,8}(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (content) return decodeEntities(content[1] ?? content[2]).trim();
  }
  return "";
}

const tidy = (text) => text.replace(/\s+/g, " ").trim().slice(0, 80);

/** What a page says about its game. Every field may be empty. */
export function pageInfo(html, pageUrl) {
  const page = html.slice(0, MAX_PAGE);
  const heading = /<h1\b[^<>]{0,300}game_title[^<>]{0,300}>([^<]{1,300})</i.exec(page)?.[1];
  const tab = decodeEntities(/<title[^<>]{0,100}>([^<]{1,300})</i.exec(page)?.[1] || "").trim();
  // itch writes "Game by Author" in the tab
  const by = /^(.*)\sby\s(.{1,60})$/s.exec(tab);
  const isItch = /(^|\.)itch\.io$/.test(new URL(pageUrl).hostname);
  const image = meta(page, "og:image");
  return {
    title: tidy(decodeEntities(heading || "") || (isItch && by?.[1]) || meta(page, "og:title") || tab),
    author: tidy((isItch && by?.[2]) || meta(page, "author")),
    picture: (image && resolve(image, pageUrl)?.href) || "",
  };
}

/**
 * The cart of a BBS thread or post: the first one the page links to, which is
 * the one of the first post. Old carts are only numbers.
 */
export function cartOfBbsPage(html) {
  const links = html
    .slice(0, MAX_PAGE)
    .matchAll(/["'](?:https:\/\/www\.lexaloffle\.com)?\/bbs\/cposts\/[a-z0-9_]{1,2}\/([a-z0-9_]{1,64}(?:-\d{1,5})?)\.p8\.png["']/gi);
  for (const [, id] of links) {
    if (!/^(dropped|untitled)/i.test(id)) return id.toLowerCase();
  }
  return null;
}
