/*
 * How much the picture looks like a tape that is wound. The shader in crt.js
 * draws it. Rewinding is the strong one, fast forward only a hint of it.
 */
const FADE = 160; // ms
const STRENGTH = { rewind: 1, still: 0.3, fast: 0.4 };

export class Tape {
  constructor({ calm = matchMedia("(prefers-reduced-motion: reduce)") } = {}) {
    this.calm = calm;
    this.amount = 0;
    this.target = 0;
    this.direction = 0; // of the lines that roll through
    this.last = null;
    this.time = 0;
  }

  /** @param {"rewind"|"still"|"fast"|null} kind */
  play(kind) {
    this.target = STRENGTH[kind] || 0;
    if (kind) this.direction = kind === "fast" ? -1 : 1;
  }

  /** Once per frame. */
  step(now = performance.now()) {
    const passed = Math.min(50, now - (this.last ?? now));
    this.last = now;
    this.time = (this.time + (passed / 1000) * this.direction + 600) % 600;
    const step = passed / FADE;
    this.amount += Math.min(step, Math.max(-step, this.target - this.amount));
  }

  get isOn() {
    return this.amount > 0 || this.target > 0;
  }

  get isCalm() {
    return this.calm.matches;
  }
}
