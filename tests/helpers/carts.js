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
