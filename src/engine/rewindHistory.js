import { deflateSync, inflateSync } from "fflate";

const PAGE = 4096;
const WORDS = PAGE / 4;

/*
 * The last moments of a game: the newest one complete, and for each before it
 * what was different, packed. Of over 20 MB only a few hundred KB change.
 *
 * Moments are buffers of the same size, a multiple of PAGE.
 */
export class RewindHistory {
  /** @param {number} limit how many moments before the newest are kept */
  constructor(limit) {
    this.limit = limit;
    this.newest = null; // { buffer, used, ticks }
    this.steps = [];
  }

  /** Takes the buffer over. Returns the one that is not needed any more, if any. */
  add(moment) {
    const before = this.newest;
    this.newest = moment;
    if (!before) return null;

    const now = new Uint32Array(moment.buffer);
    const old = new Uint32Array(before.buffer);
    const pages = [];
    for (let page = 0; page * WORDS < now.length; page++) {
      if (isDifferent(now, old, page * WORDS)) pages.push(page);
    }
    const changes = new Uint32Array(pages.length * WORDS);
    pages.forEach((page, n) => xor(changes, n * WORDS, now, old, page * WORDS));
    this.steps.push({
      pages,
      changes: deflateSync(new Uint8Array(changes.buffer), { level: 1 }),
      used: before.used,
      ticks: before.ticks,
    });
    if (this.steps.length > this.limit) this.steps.shift();
    return before.buffer;
  }

  /** Forgets the newest moments, and copies the one that is the newest then. */
  goBack(count, buffer) {
    const words = new Uint32Array(this.newest.buffer);
    while (count-- > 0 && this.steps.length) {
      const { pages, changes, used, ticks } = this.steps.pop();
      const unpacked = new Uint32Array(inflateSync(changes).buffer);
      pages.forEach((page, n) => {
        const start = page * WORDS;
        for (let i = 0; i < WORDS; i++) words[start + i] ^= unpacked[n * WORDS + i];
      });
      Object.assign(this.newest, { used, ticks });
    }
    new Uint32Array(buffer).set(words);
    return { buffer, used: this.newest.used, ticks: this.newest.ticks };
  }
}

function isDifferent(a, b, start) {
  // eight at a time: most pages are the same, so all of them are read
  for (let i = start, end = start + WORDS; i < end; i += 8) {
    if (
      (a[i] ^ b[i]) | (a[i + 1] ^ b[i + 1]) | (a[i + 2] ^ b[i + 2]) | (a[i + 3] ^ b[i + 3]) |
      (a[i + 4] ^ b[i + 4]) | (a[i + 5] ^ b[i + 5]) | (a[i + 6] ^ b[i + 6]) | (a[i + 7] ^ b[i + 7])
    ) {
      return true;
    }
  }
  return false;
}

function xor(target, at, a, b, start) {
  for (let i = 0; i < WORDS; i++) target[at + i] = a[start + i] ^ b[start + i];
}

/** Size of the buffers for a heap, with some space to grow. */
export const bufferSize = (used) => Math.ceil((used * 1.05) / PAGE) * PAGE;
