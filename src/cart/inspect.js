import { readCode } from "./code";
import { decodeP8scii } from "./p8scii";
import { CartError, readCartPng } from "./rom";
import { isP8Text, parseP8Text } from "./p8text";
import { isPng } from "./png";

/** Reads any cart file. Returns { rom, version, image?, label? }. */
export function readCart(bytes) {
  if (isPng(bytes)) return readCartPng(bytes);
  if (isP8Text(bytes)) {
    try {
      return parseP8Text(new TextDecoder().decode(bytes));
    } catch (e) {
      throw new CartError(e.message, { cause: e });
    }
  }
  throw new CartError("This file isn't a PICO-8 cart.");
}

const clean = (line) =>
  line
    .replace(/^--(\[\[)?/, "")
    .replace(/^[\s~=*_\-#.]+|[\s~=*_\-#.]+$/g, "")
    .trim();

/** By convention the first two lines are "-- title" and "-- by author". */
function readCredits(code) {
  const lines = code.split("\n", 6).map((l) => l.trim()).filter(Boolean);
  if (!lines[0]?.startsWith("--")) return { title: "", author: "" };
  const title = clean(lines[0]);
  const second = lines[1]?.startsWith("--") ? clean(lines[1]) : "";
  const by = /^(?:by|author:?|\(c\))\s+(.{1,40})$/i.exec(second);
  return {
    title: title.length <= 40 ? title : "",
    author: by ? by[1].trim() : "",
  };
}

/**
 * Names of other carts this one may load: "#id" for BBS carts, anything else
 * for files. These are guesses to be checked against carts that exist.
 */
function readReferences(code) {
  const usesLoad = /\b(?:re)?load\b|\bcstore\b/.test(code);
  if (!usesLoad) return { usesLoad, refs: [], prefixes: [] };
  const refs = new Set();
  for (const [, name] of code.matchAll(/["']([#a-z0-9_\-/.]{2,64})(?=["'])/g)) {
    if (name.startsWith("#") ? /^#[a-z0-9_]+(-\d+)?$/.test(name) : /[a-z0-9]/.test(name)) {
      refs.add(name);
    }
  }
  // "level_"..n..".p8"
  const prefixes = new Set();
  for (const [, prefix] of code.matchAll(/["'](#?[a-z0-9_\-/]{2,48})["']\s*\.\./g)) {
    prefixes.add(prefix);
  }
  const important = (name) => name.startsWith("#") || name.includes(".p8");
  return {
    usesLoad,
    refs: [...refs].sort((a, b) => important(b) - important(a)).slice(0, 60),
    prefixes: [...prefixes].slice(0, 20),
  };
}

/** What the library wants to know about a cart. */
export function inspectCart(cart) {
  let code;
  try {
    code = decodeP8scii(readCode(cart.rom));
  } catch (e) {
    throw new CartError("This cart is damaged and can't be read.", { cause: e });
  }
  return {
    ...readCredits(code),
    ...readReferences(code),
    // carts opt in to mouse and keyboard with poke(0x5f2d, ...)
    devkit: /0x5f2d|24365/i.test(code),
  };
}
