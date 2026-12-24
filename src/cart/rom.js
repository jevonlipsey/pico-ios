import { decodePng, encodePng, isPng } from "./png";

export const ROM_SIZE = 0x8000;
const CART_WIDTH = 160;
const CART_HEIGHT = 205;
const VERSION_ADDRESS = 0x8000;

export class CartError extends Error {}

/** Reads the data hidden in a .p8.png, two bits per colour channel. */
export function readCartPng(bytes) {
  let image;
  try {
    image = decodePng(bytes);
  } catch (e) {
    throw new CartError(
      isPng(bytes)
        ? "This image isn't a PICO-8 cart, or it was changed when it was saved."
        : "This file isn't a PICO-8 cart.",
      { cause: e },
    );
  }
  if (image.width !== CART_WIDTH || image.height !== CART_HEIGHT) {
    throw new CartError(
      "This image isn't a PICO-8 cart. Save the full-size cart picture, not a preview.",
    );
  }

  const { rgba } = image;
  const data = new Uint8Array(CART_WIDTH * CART_HEIGHT);
  for (let i = 0; i < data.length; i++) {
    const p = i * 4;
    data[i] =
      ((rgba[p + 3] & 3) << 6) |
      ((rgba[p] & 3) << 4) |
      ((rgba[p + 1] & 3) << 2) |
      (rgba[p + 2] & 3);
  }
  return { rom: data.slice(0, ROM_SIZE), version: data[VERSION_ADDRESS], image };
}

/** Hides a ROM in a 160x205 picture. */
export function writeCartPng(rom, picture, version = 42) {
  const rgba = Uint8Array.from(picture.rgba);
  const data = new Uint8Array(CART_WIDTH * CART_HEIGHT);
  data.set(rom);
  data[VERSION_ADDRESS] = version;
  for (let i = 0; i < data.length; i++) {
    const p = i * 4;
    rgba[p + 3] = (255 & ~3) | (data[i] >> 6);
    rgba[p] = (rgba[p] & ~3) | ((data[i] >> 4) & 3);
    rgba[p + 1] = (rgba[p + 1] & ~3) | ((data[i] >> 2) & 3);
    rgba[p + 2] = (rgba[p + 2] & ~3) | (data[i] & 3);
  }
  return encodePng({ width: CART_WIDTH, height: CART_HEIGHT, rgba });
}
