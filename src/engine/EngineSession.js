import { restoreCartdata, mirrorCartdata } from "../saves/cartdata";

const START_TIMEOUT = 20000;

/*
 * One run of one game. The engine lives in an iframe that is thrown away
 * afterwards, which frees its memory (see public/engine/frame.js).
 *
 * `events` may have: onStart(), onFrame() before and onDraw() after each
 * frame, onQuit(), onCrash(message), onMessages(lines), onImage(dataUrl),
 * onFile(name, contents), onCopy(text), onFetch(promise)
 */
export class EngineSession {
  constructor(launch, events = {}) {
    this.launch = launch;
    this.events = events;
    this.state = "new"; // -> starting -> running -> closed | failed
    this.pauses = new Set();
    this.log = [];
  }

  /** Resolves once the cart runs. */
  async start(container, { bootSpeed = 12, setup } = {}) {
    this.state = "starting";
    this.iframe = document.createElement("iframe");
    // relative, because the app may not be at the root of its origin
    this.iframe.src = `${import.meta.env.BASE_URL}engine/index.html`;
    this.iframe.title = "PICO-8";
    this.iframe.tabIndex = -1;
    // input goes through the app, so focus must not end up in here
    this.iframe.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none";
    const loaded = new Promise((resolve, reject) => {
      this.iframe.onload = resolve;
      this.iframe.onerror = () => reject(new Error("The engine could not be loaded."));
    });
    container.append(this.iframe);
    await loaded;
    if (this.state === "closed") return;

    this.window = this.iframe.contentWindow;
    this.p8 = this.window.P8;
    if (!this.p8) return this.fail("The engine could not be loaded.");
    setup?.(this);
    // in the corner it would move the view of games that scroll at the edges
    if (this.launch.mouse) this.setMouse(64, 64, 0);

    const running = new Promise((resolve, reject) => {
      this.settle = { resolve, reject };
    });
    this.armTimeout();
    const { carts, bbsId, param } = this.launch;
    this.p8.start({ carts, bbsId, param, bootSpeed }, this.createHost());
    return running;
  }

  armTimeout() {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.fail("This cart did not start."), START_TIMEOUT);
  }

  createHost() {
    return {
      fetch: async (url) => {
        // slow networks should not count as a cart that does not start
        clearTimeout(this.timeout);
        let bytes = null;
        try {
          const request = this.launch.fetch(url);
          this.events.onFetch?.(request);
          bytes = await request;
        } catch (e) {
          console.warn("[engine] request failed", url, e);
        }
        if (this.state === "starting") {
          if (bytes) this.armTimeout();
          else this.fail("This cart could not be loaded.");
        }
        return bytes;
      },
      onMount: (FS) => restoreCartdata(FS),
      onFlush: (FS) => mirrorCartdata(FS),
      onStart: () => {
        clearTimeout(this.timeout);
        if (this.state !== "starting") return;
        this.state = "running";
        this.settle.resolve();
        this.events.onStart?.();
      },
      onPrint: (text) => {
        this.log.push(text);
        if (this.log.length > 200) this.log.shift();
      },
      onCrash: (what) => {
        console.error("[engine] crashed", what);
        this.fail("The engine crashed.");
      },
      onFrame: () => this.events.onFrame?.(),
      onDraw: () => this.events.onDraw?.(),
      onQuit: () => this.events.onQuit?.(),
      onMessages: (lines) => this.events.onMessages?.(lines),
      onImage: (dataUrl) => this.events.onImage?.(dataUrl),
      onFile: (name, contents) => this.events.onFile?.(name, contents),
      onCopy: (text) => this.events.onCopy?.(text),
    };
  }

  fail(message) {
    if (this.state === "closed" || this.state === "failed") return;
    const starting = this.state === "starting";
    this.state = "failed";
    clearTimeout(this.timeout);
    if (starting && this.settle) this.settle.reject(new Error(message));
    else if (starting) throw new Error(message);
    else this.events.onCrash?.(message);
  }

  get running() {
    return this.state === "running";
  }

  get canvas() {
    return this.window?.document.getElementById("canvas");
  }

  /*
   * Several things can pause a game at once: the menu, the app being in the
   * background. It continues when none of them is left.
   */
  pause(reason) {
    this.pauses.add(reason);
    this.p8?.pause();
  }

  resume(reason) {
    this.pauses.delete(reason);
    if (!this.pauses.size) this.p8?.resume();
  }

  /** @param {number[]} masks one per player */
  setButtons(masks) {
    if (!this.window || this.state === "closed") return;
    for (let i = 0; i < 8; i++) this.window.pico8_buttons[i] = masks[i] || 0;
  }

  /** x and y in cart pixels, buttons: 1 left, 2 right. */
  setMouse(x, y, buttons) {
    if (!this.window || this.state === "closed") return;
    this.window.pico8_mouse = [Math.round(x), Math.round(y), buttons];
  }

  key(type, event) {
    if (this.running) this.p8.key(type, event);
  }

  paste(text) {
    if (this.running) this.p8.paste(text);
  }

  setSpeed(speed) {
    if (this.p8) this.p8.speed = speed;
  }

  setMuted(muted) {
    this.p8?.setMuted(muted);
  }

  /** @param {number} level 0 to 1 */
  setVolume(level) {
    this.p8?.setVolume(level);
  }

  setAudioMode(mode) {
    this.p8?.setAudioMode(mode);
  }

  unlockAudio() {
    this.p8?.unlockAudio();
  }

  saveGif() {
    if (this.running) this.p8.saveGif();
  }

  /** PNG data URL of what is on screen. */
  screenshot(scale = 1) {
    const source = this.canvas;
    if (!source) return null;
    const copy = document.createElement("canvas");
    copy.width = copy.height = 128 * scale;
    const context = copy.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(source, 0, 0, copy.width, copy.height);
    return copy.toDataURL("image/png");
  }

  snapshot() {
    if (!this.running) throw new Error("The game is not running.");
    return { ...this.p8.snapshot(), screenshot: this.screenshot() };
  }

  restore({ heap, ticks }) {
    if (!this.running) throw new Error("The game is not running.");
    this.p8.restore(heap, ticks);
  }

  // for Rewind.js, which does this too often to make a new snapshot each time
  get memoryUsed() {
    return this.p8.used();
  }

  copyMemory(bytes) {
    return this.p8.copyInto(bytes);
  }

  /** What is on screen, 128 x 128 RGBA in words. Only valid until the next frame. */
  get pixels() {
    return this.p8?.pixels() ?? null;
  }

  /** Lets `write` change them, and shows that until the next frame. */
  showPixels(write) {
    const { pixels } = this;
    if (!pixels) return;
    write(pixels);
    this.p8.showPixels();
  }

  close() {
    if (this.state === "closed") return;
    this.state = "closed";
    clearTimeout(this.timeout);
    try {
      this.p8?.destroy();
    } finally {
      this.iframe?.remove();
      this.iframe = this.window = this.p8 = null;
    }
  }
}
