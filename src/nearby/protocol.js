import { deflateSync, inflateSync } from "fflate";

/*
 * What devices that play together say to each other. The first byte is the
 * kind of message.
 *
 * The game only runs on the host. Guests get its picture and send back their
 * buttons, so every cart works and nothing can get out of step.
 */
export const Kind = Object.freeze({ PICTURE: 1, BUTTONS: 2, SEEN: 3, INFO: 4 });

export const SIZE = 128;
const PIXELS = SIZE * SIZE;

/** @param {Uint8ClampedArray} rgba 128 x 128 pixels */
export function encodePicture(rgba) {
  const colors = new Uint32Array(rgba.buffer, rgba.byteOffset, PIXELS);
  const palette = new Map();
  const indexes = new Uint8Array(PIXELS);
  for (let i = 0; i < PIXELS; i++) {
    let index = palette.get(colors[i]);
    if (index === undefined) {
      // PICO-8 has 32 colors
      index = Math.min(palette.size, 255);
      palette.set(colors[i], index);
    }
    indexes[i] = index;
  }
  const count = Math.min(palette.size, 255);
  const packed = deflateSync(indexes, { level: 1 });
  const message = new Uint8Array(2 + count * 3 + packed.length);
  message[0] = Kind.PICTURE;
  message[1] = count;
  for (const [color, index] of palette) {
    if (index < count) message.set([color & 255, (color >> 8) & 255, (color >> 16) & 255], 2 + index * 3);
  }
  message.set(packed, 2 + count * 3);
  return message;
}

/** Throws if the message is damaged. */
export function decodePicture(message) {
  const count = message[1];
  const start = 2 + count * 3;
  // a fixed output, so a bad message cannot use up the memory
  const indexes = inflateSync(message.subarray(start), { out: new Uint8Array(PIXELS) });
  if (indexes.length !== PIXELS) throw new Error("wrong size");
  const rgba = new Uint8ClampedArray(PIXELS * 4);
  for (let i = 0; i < PIXELS; i++) {
    const color = 2 + Math.min(indexes[i], count - 1) * 3;
    rgba[i * 4] = message[color];
    rgba[i * 4 + 1] = message[color + 1];
    rgba[i * 4 + 2] = message[color + 2];
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

export const encodeInfo = (info) => {
  const text = new TextEncoder().encode(JSON.stringify(info));
  const message = new Uint8Array(1 + text.length);
  message[0] = Kind.INFO;
  message.set(text, 1);
  return message;
};
export const decodeInfo = (message) => JSON.parse(new TextDecoder().decode(message.subarray(1)));
