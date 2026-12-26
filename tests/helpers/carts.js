import { writeCode } from "../../src/cart/code";
import { encodeP8scii } from "../../src/cart/p8scii";
import { drawCart } from "../../src/cart/picture";
import { ROM_SIZE, writeCartPng } from "../../src/cart/rom";

/** A cart file with this Lua source. */
export function makeCart(source, change) {
  const rom = new Uint8Array(ROM_SIZE);
  writeCode(rom, encodeP8scii(source));
  change?.(rom);
  return writeCartPng(rom, drawCart());
}

export const makeP8 = (lua, sections = "") =>
  new TextEncoder().encode(
    `pico-8 cartridge // http://www.pico-8.com\nversion 42\n__lua__\n${lua}\n${sections}`,
  );

/** The script of a web export with these carts, { name: rom }. */
export function makeScript(carts, quote = "`") {
  const names = Object.keys(carts).map((name) => `${quote}${name}${quote}`);
  const data = Object.values(carts).flatMap((rom) => Array.from(rom));
  const lines = data.map((b, i) => (i % 32 ? b : `\n${b}`));
  return `var _cartname=[${names.join(", ")}];\nvar _cdpos=0;\nvar _cartdat=[${lines}];\nvar Module;`;
}

/** The ROM of a cart with this Lua source. */
export function makeRom(source) {
  const rom = new Uint8Array(ROM_SIZE);
  writeCode(rom, encodeP8scii(source));
  return rom;
}
