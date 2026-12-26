import { Reel } from "./reel";
import { bufferSize } from "./rewindHistory";

const EVERY = 500;
/** Moments that are kept: 30 seconds. */
export const LIMIT = 60;
const PICTURE = 1000 / 30;
// too slow for this device: copies that take longer than this, or that find
// the last one still being packed, for most of the last ones
const SLOW_COPY = 10;
const CHECKED = 20;
// then only every fourth frame gets a picture
const SLOW_PICTURE = 2;

/*
 * Keeps the last 30 seconds of a running game, in two ways:
 *
 * - Moments, the whole memory of the engine every half second. These are what
 *   the game can go on from. Copying takes a millisecond or two, and a worker
 *   packs what changed. Two buffers take turns, nothing is allocated.
 * - Pictures, 30 per second. These are only for looking at, see reel.js.
 *
 * Every moment also has its picture, so nothing jumps when the game goes on.
 * Times are in ms of playing, pauses do not count.
 *
 * `onStop(reason)` is called when it cannot go on: "slow" or "failed".
 */
export class Rewind {
  constructor(session, { onStop, now = () => performance.now(), createWorker = startWorker } = {}) {
    Object.assign(this, { session, onStop, now, createWorker });
    this.checks = [];
    this.every = PICTURE;
    this.pictureCost = 0;
    this.time = 0;
    this.lastFrame = null;
    this.begin();
  }

  /** With nothing in it. Also when the game has outgrown the buffers. */
  begin() {
    this.worker?.terminate();
    this.moments = []; // times, the oldest first
    this.reel = new Reel();
    this.lastMoment = this.time;
    this.lastPicture = -Infinity;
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
    if (this.closed || this.isBusy) return;
    const start = this.now();
    // a longer gap was a pause
    const passed = start - (this.lastFrame ?? start);
    this.time += passed < 250 ? passed : PICTURE / 2;
    this.lastFrame = start;

    // frames are not exactly on time
    if (this.time - this.lastMoment >= EVERY - 4) this.addMoment(start);
    else if (this.time - this.lastPicture >= this.every - 4) this.addPicture();
  }

  addPicture() {
    if (this.lastPicture === this.time) return true;
    const start = this.now();
    const { pixels } = this.session;
    if (!pixels) return false;
    this.reel.add(this.time, pixels);
    this.lastPicture = this.time;
    // about the last second
    this.pictureCost += (this.now() - start - this.pictureCost) / 30;
    if (this.pictureCost > SLOW_PICTURE) this.every = PICTURE * 2;
    return true;
  }

  addMoment(start) {
    this.lastMoment = this.time;
    if (this.session.memoryUsed > this.size) return this.begin();
    const buffer = this.buffers.pop();
    if (!buffer) {
      this.addPicture();
      return this.check(true);
    }
    const { used, ticks } = this.session.copyMemory(new Uint8Array(buffer));
    this.worker.postMessage({ type: "add", moment: { buffer, used, ticks } }, [buffer]);
    this.check(this.now() - start > SLOW_COPY);
    if (this.closed) return;
    this.addPicture();
    this.moments.push(this.time);
    if (this.moments.length > LIMIT + 1) this.moments.shift();
    this.reel.dropBefore(this.moments[0]);
  }

  check(isSlow) {
    this.checks.push(isSlow);
    if (this.checks.length < CHECKED) return;
    if (this.checks.filter(Boolean).length > CHECKED / 2) this.stop("slow");
    this.checks.shift();
  }

  // -------------------------------------------------------------- going back

  /** How many moments the game can go on from. */
  get length() {
    return this.closed ? 0 : this.moments.length;
  }

  /** The first time to go back to. The last one is `time`. */
  get oldest() {
    return this.moments[0];
  }

  /** Before going back: what is on screen is the last picture. */
  hold() {
    this.addPicture();
    this.shown = -1;
  }

  /** Shows the picture of a time in the paused game. */
  show(time) {
    const place = this.reel.find(time);
    if (place === this.shown || !this.reel.length) return;
    this.shown = place;
    this.session.showPixels((pixels) => this.reel.read(place, pixels));
  }

  /** The time closest to this one that the game can go on from. */
  closest(time) {
    // where the game was needs nothing
    return [...this.moments, this.time].reduce((best, at) => (Math.abs(at - time) <= Math.abs(best - time) ? at : best));
  }

  /**
   * Gets a moment ready. Resolves to a function that puts the game there, what
   * came after it is gone then.
   */
  async prepare(time) {
    const nothing = () => {};
    const place = this.moments.indexOf(time);
    if (place < 0 || this.closed || this.isBusy) return nothing;
    this.isBusy = true;
    if (!this.buffers.length) await new Promise((resolve) => (this.waiting = resolve));
    if (this.closed) return nothing;
    const buffer = this.buffers.pop();
    const moment = await new Promise((resolve) => {
      this.answer = resolve;
      this.worker.postMessage({ type: "back", count: this.moments.length - 1 - place, buffer }, [buffer]);
    });
    if (!moment || this.closed) return nothing;
    return () => {
      this.isBusy = false;
      if (this.closed) return;
      this.buffers.push(moment.buffer);
      this.moments.length = place + 1;
      this.reel.dropAfter(time);
      this.time = this.lastMoment = this.lastPicture = time;
      this.lastFrame = null;
      this.session.restore({ heap: new Uint8Array(moment.buffer, 0, moment.used), ticks: moment.ticks });
    };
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
    this.reel = new Reel();
  }
}

const startWorker = () => new Worker(new URL("./rewindWorker.js", import.meta.url), { type: "module" });
