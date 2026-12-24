import { writeCode } from "./code";
import { encodeP8scii } from "./p8scii";
import { ROM_SIZE } from "./rom";

const HEADER = "pico-8 cartridge";

export const isP8Text = (bytes) =>
  HEADER.split("").every((c, i) => bytes[i] === c.charCodeAt(0));

/** Parses a .p8 text cart. Returns the ROM and, if there is one, the label. */
export function parseP8Text(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (!lines[0]?.startsWith(HEADER)) throw new Error("not a .p8 cart");

  const sections = {};
  let current = null;
  for (const line of lines.slice(1)) {
    const match = /^__([a-z]+)__$/.exec(line);
    if (match) {
      current = match[1];
      sections[current] = [];
    } else if (current) {
      sections[current].push(line);
    }
  }
  if (/^\s*#include\s/m.test((sections.lua || []).join("\n"))) {
    throw new Error("This cart uses #include. Save it as .p8.png in PICO-8 first.");
  }

  const rom = new Uint8Array(ROM_SIZE);
  const hex = (s) => parseInt(s, 16) || 0;

  // pixels: one digit each, left pixel in the low nibble
  (sections.gfx || []).slice(0, 128).forEach((line, y) => {
    for (let x = 0; x < 64 && x * 2 < line.length; x++) {
      rom[y * 64 + x] = hex(line[x * 2]) | (hex(line[x * 2 + 1]) << 4);
    }
  });
  const plain = (name, start, rows, width) =>
    (sections[name] || []).slice(0, rows).forEach((line, y) => {
      for (let x = 0; x < width && x * 2 < line.length; x++) {
        rom[start + y * width + x] = hex(line.substr(x * 2, 2));
      }
    });
  plain("map", 0x2000, 32, 128);
  plain("gff", 0x3000, 2, 128);

  (sections.music || []).slice(0, 64).forEach((line, i) => {
    const [flags, tracks = ""] = line.trim().split(/\s+/);
    if (!tracks) return;
    for (let t = 0; t < 4; t++) {
      rom[0x3100 + i * 4 + t] =
        (hex(tracks.substr(t * 2, 2)) & 0x7f) | (((hex(flags) >> t) & 1) << 7);
    }
  });

  (sections.sfx || []).slice(0, 64).forEach((line, i) => {
    if (line.length < 168) return;
    const base = 0x3200 + i * 68;
    for (let n = 0; n < 32; n++) {
      const note = line.substr(8 + n * 5, 5);
      const pitch = hex(note.slice(0, 2)) & 63;
      const wave = hex(note[2]);
      const value =
        pitch |
        ((wave & 7) << 6) |
        ((hex(note[3]) & 7) << 9) |
        ((hex(note[4]) & 7) << 12) |
        ((wave >> 3) << 15);
      rom[base + n * 2] = value & 255;
      rom[base + n * 2 + 1] = value >> 8;
    }
    for (let b = 0; b < 4; b++) rom[base + 64 + b] = hex(line.substr(b * 2, 2));
  });

  let code = (sections.lua || []).join("\n");
  if (code.endsWith("\n")) code = code.slice(0, -1);
  writeCode(rom, encodeP8scii(code));

  let label = null;
  const labelLines = (sections.label || []).filter((l) => l.length >= 128);
  if (labelLines.length >= 128) {
    // 0-f are the normal colours, g-v the extra ones
    label = new Uint8Array(128 * 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++)
        label[y * 128 + x] = parseInt(labelLines[y][x], 32) || 0;
  }

  const version = parseInt(/^version (\d+)/m.exec(text)?.[1] || "0", 10);
  return { rom, label, version };
}
