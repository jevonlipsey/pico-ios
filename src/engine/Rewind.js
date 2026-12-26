import { bufferSize } from "./rewindHistory";

const EVERY = 500;
/** Moments that are kept: 30 seconds. */
export const LIMIT = 60;
const SIZE = 128;
const COLUMNS = 8;
// too slow for this device: copies that take longer than this, or that find
// the last one still being packed, for most of the last ones
const SLOW_COPY = 10;
const CHECKED = 20;

/*
 * Keeps the last 30 seconds of a running game. Every half second the memory of
 * the engine is copied, which takes a millisecond or two. A worker packs what
 * changed. Two buffers take turns, so nothing is allocated while playing.
 *
 * Each moment also has a small picture, so that going through them does not
 * touch the game. Only `goTo` does.
 *
 * `onStop(reason)` is called when it cannot go on: "slow" or "failed".
 */
export class Rewind {
  constructor(session, { onStop, now = () => performance.now(), createWorker = startWorker } = {}) {
    this.session = session;
    this.onStop = onStop;
    this.now = now;
    this.createWorker = createWorker;
    this.last = now();
    this.checks = [];
    this.pictures = Object.assign(document.createElement("canvas"), {
      width: SIZE * COLUMNS,
      height: SIZE * Math.ceil((LIMIT + 2) / COLUMNS),
    }).getContext("2d");
    this.begin();
  }

  /** With nothing in it. Also when the game has outgrown the buffers. */
  begin() {
    this.worker?.terminate();
    this.moments = []; // { time, slot }, the oldest first
    this.count = 0;
    this.time = 0; // played, in ms
    this.ticks = null;
    this.size = bufferSize(this.session.memoryUsed);
    this.buffers = [new ArrayBuffer(this.size), new ArrayBuffer(this.size)];
    this.waiting = null;
    this.worker = this.createWorker();
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.worker.onerror = (e) => {
      console.error("[rewind] failed", e.message);
      this.stop("failed");
    };
    this.worker.postMessage({ type: "start", limit: LIMIT });
  }

  receive({ type, buffer, moment }) {
    if (type === "moment") return this.answer?.(moment);
    if (!buffer) return;
    this.buffers.push(buffer);
    this.waiting?.();
    this.waiting = null;
  }

  /** After every frame. */
  tick() {
    if (this.closed) return;
    this.countTime();
    const start = this.now();
    if (this.isBusy || start - this.last < EVERY) return;
    this.last = start;
    if (this.session.memoryUsed > this.size) return this.begin();
    const buffer = this.buffers.pop();
    if (!buffer) return this.check(true);

    const { used, ticks } = this.session.copyMemory(new Uint8Array(buffer));
    this.worker.postMessage({ type: "add", moment: { buffer, used, ticks } }, [buffer]);
    this.moments.push({ time: this.time, slot: this.drawPicture() });
    if (this.moments.length > LIMIT + 1) this.moments.shift();
    this.check(this.now() - start > SLOW_COPY);
  }

  /** The clock of the game jumps when a save is loaded, and is off while it is paused. */
  countTime() {
    const { ticks } = this.session;
    const passed = ticks - (this.ticks ?? ticks);
    if (passed > 0 && passed < 1000) this.time += passed;
    this.ticks = ticks;
  }

  check(isSlow) {
    this.checks.push(isSlow);
    if (this.checks.length < CHECKED) return;
    if (this.checks.filter(Boolean).length > CHECKED / 2) this.stop("slow");
    this.checks.shift();
  }

  /** The place of a moment in the sheet with all pictures. */
  at = (slot) => [(slot % COLUMNS) * SIZE, Math.floor(slot / COLUMNS) * SIZE, SIZE, SIZE];

  // the last place is for the picture that is on screen when going back starts
  drawPicture(slot = this.count++ % (LIMIT + 1)) {
    this.pictures.imageSmoothingEnabled = false;
    this.pictures.drawImage(this.session.canvas, ...this.at(slot));
    return slot;
  }

  // -------------------------------------------------------------- going back

  /** How far one can go back. */
  get length() {
    return this.closed ? 0 : this.moments.length;
  }

  hold() {
    this.drawPicture(LIMIT + 1);
  }

  /** Where to begin: a moment that just was would not look like going back. */
  get first() {
    const newest = this.moments.at(-1);
    return this.length > 1 && this.time - newest.time < EVERY / 2 ? 2 : 1;
  }

  moment = (back) => this.moments[this.moments.length - back];

  /** @param {number} back 1 is the newest moment, 0 where the game was */
  seconds(back) {
    return back ? (this.time - this.moment(back).time) / 1000 : 0;
  }

  /** Shows a moment on the canvas of the paused game. */
  show(back) {
    this.session.drawPicture(this.pictures.canvas, this.at(back ? this.moment(back).slot : LIMIT + 1));
  }

  /** Puts the game there. What came after it is gone. */
  async goTo(back) {
    if (!back || this.closed || this.isBusy) return;
    this.isBusy = true;
    try {
      if (!this.buffers.length) await new Promise((resolve) => (this.waiting = resolve));
      if (this.closed) return;
      const buffer = this.buffers.pop();
      const moment = await new Promise((resolve) => {
        this.answer = resolve;
        this.worker.postMessage({ type: "back", count: back - 1, buffer }, [buffer]);
      });
      if (!moment || this.closed) return;
      this.session.restore({ heap: new Uint8Array(moment.buffer, 0, moment.used), ticks: moment.ticks });
      this.buffers.push(moment.buffer);
      this.moments.length -= back - 1;
      this.count = this.moment(1).slot + 1;
      this.time = this.moment(1).time;
      this.ticks = null;
      this.last = this.now();
    } finally {
      this.isBusy = false;
    }
  }

  // ------------------------------------------------------------------- end

  stop(reason) {
    if (this.closed) return;
    this.close();
    this.onStop?.(reason);
  }

  close() {
    this.closed = true;
    this.worker?.terminate();
    this.waiting?.();
    this.answer?.(null);
    this.buffers = [];
    this.moments = [];
    // iOS keeps the memory of a canvas for a while otherwise
    this.pictures.canvas.width = this.pictures.canvas.height = 0;
  }
}

const startWorker = () => new Worker(new URL("./rewindWorker.js", import.meta.url), { type: "module" });
