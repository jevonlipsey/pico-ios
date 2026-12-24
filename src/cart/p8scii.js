// PICO-8's character set. Bytes 0x20-0x7e are ASCII.
const LOW = "\0¹²³⁴⁵⁶⁷⁸\t\nᵇᶜ\rᵉᶠ▮■□⁙⁘‖◀▶「」¥•、。゛゜";
const HIGH = [
  "█", "▒", "🐱", "⬇️", "░", "✽", "●", "♥", "☉", "웃", "⌂", "⬅️", "😐",
  "♪", "🅾️", "◆", "…", "➡️", "★", "⧗", "⬆️", "ˇ", "∧", "❎", "▤", "▥",
  ..."あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんっゃゅょ",
  ..."アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンッャュョ",
  "◜", "◝",
];

const CHARS = [];
[...LOW].forEach((c, i) => (CHARS[i] = c));
for (let i = 0x20; i < 0x7f; i++) CHARS[i] = String.fromCharCode(i);
CHARS[0x7f] = "○";
HIGH.forEach((c, i) => (CHARS[0x80 + i] = c));

const VARIATION = "\ufe0f";
const BYTES = new Map(CHARS.map((c, i) => [c.replace(VARIATION, ""), i]));

export const decodeP8scii = (bytes) =>
  Array.from(bytes, (b) => CHARS[b]).join("");

export function encodeP8scii(text) {
  const out = [];
  for (const c of text) {
    if (c === VARIATION) continue;
    out.push(BYTES.get(c) ?? 0x3f);
  }
  return Uint8Array.from(out);
}
