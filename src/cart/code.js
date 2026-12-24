// The Lua section of a cart: 0x4300-0x7fff, stored raw or in one of two
// compressed formats.

export const CODE_START = 0x4300;
export const CODE_END = 0x8000;
const CODE_SIZE = CODE_END - CODE_START;
const MAX_CHARS = 65535;

const OLD_TABLE =
  "\n 0123456789abcdefghijklmnopqrstuvwxyz!#%(){}[]<>+=/*:;.,~_";

function readOld(data) {
  const length = data[4] * 256 + data[5];
  const out = [];
  for (let i = 8; out.length < length && i < data.length; ) {
    const byte = data[i++];
    if (byte === 0) out.push(data[i++]);
    else if (byte <= 0x3b) out.push(OLD_TABLE.charCodeAt(byte - 1));
    else {
      const next = data[i++];
      const offset = (byte - 0x3c) * 16 + (next & 15);
      const count = (next >> 4) + 2;
      if (offset === 0 || offset > out.length) throw new Error("bad code data");
      for (let n = 0; n < count; n++) out.push(out[out.length - offset]);
    }
  }
  return Uint8Array.from(out.slice(0, length));
}

function readPxa(data) {
  const length = data[4] * 256 + data[5];
  const totalBits = data.length * 8;
  let pos = 64;
  const bit = () => {
    if (pos >= totalBits) throw new Error("bad code data");
    const v = (data[pos >> 3] >> (pos & 7)) & 1;
    pos++;
    return v;
  };
  const bits = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v |= bit() << i;
    return v;
  };

  const recent = Array.from({ length: 256 }, (_, i) => i);
  const out = new Uint8Array(length);
  let n = 0;
  while (n < length) {
    if (bit()) {
      let unary = 0;
      while (bit()) unary++;
      const index = bits(4 + unary) + (((1 << unary) - 1) << 4);
      if (index > 255) throw new Error("bad code data");
      const [ch] = recent.splice(index, 1);
      recent.unshift(ch);
      out[n++] = ch;
      continue;
    }
    const offsetBits = bit() ? (bit() ? 5 : 10) : 15;
    const offset = bits(offsetBits) + 1;
    if (offsetBits === 10 && offset === 1) {
      for (let ch = bits(8); ch !== 0; ch = bits(8)) if (n < length) out[n++] = ch;
      continue;
    }
    let count = 3;
    let part;
    do {
      part = bits(3);
      count += part;
    } while (part === 7);
    if (offset > n) throw new Error("bad code data");
    for (let i = 0; i < count && n < length; i++, n++) out[n] = out[n - offset];
  }
  return out;
}

/** Returns the Lua source of a ROM as P8SCII bytes. */
export function readCode(rom) {
  const data = rom.subarray(CODE_START, CODE_END);
  const magic = (a, b, c, d) =>
    data[0] === a && data[1] === b && data[2] === c && data[3] === d;
  if (magic(0, 0x70, 0x78, 0x61)) return readPxa(data);
  if (magic(0x3a, 0x63, 0x3a, 0)) return readOld(data);
  const end = data.indexOf(0);
  return data.slice(0, end < 0 ? data.length : end);
}

const lengthBits = (length) => 3 * (Math.floor((length - 3) / 7) + 1);
// a match costs this plus lengthBits: flags and offset
const OFFSETS = [
  { max: 32, cost: 8 },
  { max: 1024, cost: 13 },
  { max: 32768, cost: 17 },
];
const RAW_START = 13;

/** Longest earlier match for every position, for each size of offset. */
function findMatches(source) {
  const heads = new Map();
  const previous = new Int32Array(source.length);
  const matches = new Array(source.length);
  for (let i = 0; i + 2 < source.length; i++) {
    const key = (source[i] << 16) | (source[i + 1] << 8) | source[i + 2];
    let candidate = heads.get(key) ?? -1;
    previous[i] = candidate;
    heads.set(key, i);

    const found = [];
    let longest = 2;
    for (let tries = 0; candidate >= 0 && tries < 400; tries++, candidate = previous[candidate]) {
      const offset = i - candidate;
      if (offset > 32768) break;
      let length = 3;
      while (i + length < source.length && source[candidate + length] === source[i + length]) length++;
      if (length <= longest) continue;
      longest = length;
      const size = OFFSETS.findIndex(({ max }) => offset <= max);
      if (found[found.length - 1]?.size === size) found.pop();
      found.push({ size, offset, length });
    }
    if (found.length) matches[i] = found;
  }
  return matches;
}

/** Bits a literal takes, given its place in the list of recent characters. */
function literalShape(index) {
  let unary = 0;
  while (index >= ((1 << (unary + 1)) - 1) << 4) unary++;
  return { unary, cost: 6 + 2 * unary };
}

/*
 * Picks the cheapest way to write the source, from the end to the start. What
 * a literal costs depends on the choices before it, so this is an estimate
 * that gets better when it is repeated.
 */
function planPxa(source, matches, literalCosts) {
  const n = source.length;
  const cost = new Float64Array(n + 1);
  const rawCost = new Float64Array(n + 1).fill(Infinity);
  const plan = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    cost[i] = literalCosts[i] + cost[i + 1];
    plan[i] = null;
    if (source[i] !== 0) {
      rawCost[i] = 8 + Math.min(rawCost[i + 1], 8 + cost[i + 1]);
      if (RAW_START + rawCost[i] < cost[i]) {
        cost[i] = RAW_START + rawCost[i];
        plan[i] = { raw: true };
      }
    }
    for (const { size, offset, length: longest } of matches[i] || []) {
      // shorter is sometimes better, but not by much
      for (let length = longest; length >= 3 && length > longest - 64; length--) {
        const total = OFFSETS[size].cost + lengthBits(length) + cost[i + length];
        if (total < cost[i]) {
          cost[i] = total;
          plan[i] = { size, offset, length };
        }
      }
    }
  }

  // turn it into steps from the start
  const steps = [];
  for (let i = 0; i < n; ) {
    const step = plan[i];
    if (step?.raw) {
      let end = i + 1;
      while (end < n && rawCost[end] < 8 + cost[end]) end++;
      steps.push({ raw: true, at: i, length: end - i });
      i = end;
    } else {
      steps.push(step ? { ...step, at: i } : { at: i, length: 1 });
      i += step ? step.length : 1;
    }
  }
  return steps;
}

function writePxa(source) {
  const matches = findMatches(source);
  const literalCosts = new Float64Array(source.length).fill(8);
  let steps;
  for (let round = 0; round < 3; round++) {
    steps = planPxa(source, matches, literalCosts);
    const recent = Array.from({ length: 256 }, (_, i) => i);
    for (const step of steps) {
      for (let i = step.at; i < step.at + step.length; i++) {
        const index = recent.indexOf(source[i]);
        literalCosts[i] = literalShape(index).cost;
        if (!step.raw && !step.offset) {
          recent.splice(index, 1);
          recent.unshift(source[i]);
        }
      }
    }
  }

  const out = new Uint8Array(CODE_SIZE);
  out.set([0, 0x70, 0x78, 0x61, source.length >> 8, source.length & 255]);
  let pos = 64;
  const bits = (value, count) => {
    for (let i = 0; i < count; i++, pos++) {
      if (pos >= CODE_SIZE * 8) throw new Error("Cart has too much code");
      if ((value >> i) & 1) out[pos >> 3] |= 1 << (pos & 7);
    }
  };

  const recent = Array.from({ length: 256 }, (_, i) => i);
  for (const { at, length, raw, size, offset } of steps) {
    if (raw) {
      // "a match with offset 1, written the long way" starts a raw block
      bits(0, 1);
      bits(1, 2);
      bits(0, 10);
      for (let i = at; i < at + length; i++) bits(source[i], 8);
      bits(0, 8);
    } else if (offset) {
      bits(0, 1);
      if (size === 0) {
        bits(3, 2);
        bits(offset - 1, 5);
      } else if (size === 1) {
        bits(1, 2);
        bits(offset - 1, 10);
      } else {
        bits(0, 1);
        bits(offset - 1, 15);
      }
      let rest = length - 3;
      for (; rest >= 7; rest -= 7) bits(7, 3);
      bits(rest, 3);
    } else {
      const index = recent.indexOf(source[at]);
      const { unary } = literalShape(index);
      bits(1, 1);
      bits((1 << unary) - 1, unary);
      bits(0, 1);
      bits(index - (((1 << unary) - 1) << 4), 4 + unary);
      recent.splice(index, 1);
      recent.unshift(source[at]);
    }
  }

  const size = (pos + 7) >> 3;
  out[6] = size >> 8;
  out[7] = size & 255;
  return out;
}

/** Writes P8SCII source into a ROM, compressing only when it has to. */
export function writeCode(rom, source) {
  if (source.length > MAX_CHARS) throw new Error("Cart has too much code");
  rom.fill(0, CODE_START, CODE_END);
  if (source.length < CODE_SIZE && !source.includes(0)) rom.set(source, CODE_START);
  else rom.set(writePxa(source), CODE_START);
}
