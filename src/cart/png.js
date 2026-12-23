import { unzlibSync, zlibSync } from "fflate";

// Carts hide data in the lowest bits of every pixel, so they need an exact
// decoder. Drawing to a canvas would premultiply alpha and corrupt them.

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const isPng = (bytes) =>
  bytes.length > 8 && SIGNATURE.every((b, i) => bytes[i] === b);

/** Decodes 8-bit RGBA, non-interlaced PNGs, the only kind PICO-8 writes. */
export function decodePng(bytes) {
  if (!isPng(bytes)) throw new Error("not a PNG");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let header = null;
  const chunks = [];
  for (let pos = 8; pos + 8 <= bytes.length; ) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const start = pos + 8;
    if (start + length > bytes.length) throw new Error("PNG is cut off");
    if (type === "IHDR") {
      header = {
        width: view.getUint32(start),
        height: view.getUint32(start + 4),
        depth: bytes[start + 8],
        color: bytes[start + 9],
        interlace: bytes[start + 12],
      };
    } else if (type === "IDAT") {
      chunks.push(bytes.subarray(start, start + length));
    } else if (type === "IEND") {
      break;
    }
    pos = start + length + 4;
  }

  if (!header) throw new Error("PNG has no header");
  const { width, height } = header;
  if (header.depth !== 8 || header.color !== 6 || header.interlace !== 0) {
    throw new Error("PNG is not 8-bit RGBA");
  }
  if (width * height > 4096 * 4096) throw new Error("PNG is too large");

  const packed = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    packed.set(chunk, offset);
    offset += chunk.length;
  }

  const raw = unzlibSync(packed);
  const stride = width * 4;
  if (raw.length < (stride + 1) * height) throw new Error("PNG is cut off");
  const rgba = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? rgba[dst + x - 4] : 0;
      const b = y > 0 ? rgba[dst + x - stride] : 0;
      let predicted = 0;
      if (filter === 1) predicted = a;
      else if (filter === 2) predicted = b;
      else if (filter === 3) predicted = (a + b) >> 1;
      else if (filter === 4) {
        const c = x >= 4 && y > 0 ? rgba[dst + x - stride - 4] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      rgba[dst + x] = raw[src + x] + predicted;
    }
  }
  return { width, height, rgba };
}

let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256).map((_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
      return n;
    });
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function encodePng({ width, height, rgba }) {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);

  const parts = [Uint8Array.from(SIGNATURE)];
  for (const [type, data] of [
    ["IHDR", header],
    ["IDAT", zlibSync(raw, { level: 9 })],
    ["IEND", new Uint8Array(0)],
  ]) {
    const chunk = new Uint8Array(data.length + 12);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    parts.push(chunk);
  }

  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
