import source from "../assets/testcart.lua?raw";
import { writeCode } from "./code";
import { encodeP8scii } from "./p8scii";
import { ROM_SIZE } from "./rom";

/**
 * Stands for the built-in cart that shows whether everything works. It is
 * never in the library, and as this is not a file name, no cart can have it.
 */
export const TEST_CART = "pocket8_test";

export function makeTestRom() {
  const rom = new Uint8Array(ROM_SIZE);
  writeCode(rom, encodeP8scii(source));
  return rom;
}
