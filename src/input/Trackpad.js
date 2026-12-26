/*
 * The mouse of a cart, moved like with the trackpad of a laptop. It holds where
 * the cursor is, in cart pixels with fractions, and turns fingers, the click
 * buttons and the right stick of a gamepad into send(x, y, buttons).
 */
import { PRESS_TIME } from "./TapMouse";

export const LEFT_CLICK = 1;
export const RIGHT_CLICK = 2;
/** The last pixel of a cart. */
const MAX = 127;

/*
 * How far the cursor goes, in cart pixels per CSS pixel of the finger, by how
 * fast the finger is in CSS pixels per second. Slow is five pixels of the finger
 * for one of the cart, so any pixel can be hit. Fast is enough to cross the
 * picture with a swipe of 100 pixels, which fits on the pad. Smooth in between.
 */
export const GAIN = { slow: 0.2, fast: 1.3, from: 30, to: 600 };

export function gainAt(speed) {
  const t = clamp((speed - GAIN.from) / (GAIN.to - GAIN.from), 0, 1);
  return GAIN.slow + (GAIN.fast - GAIN.slow) * t * t * (3 - 2 * t);
}

/** A finger rolls a little when it lands and lifts. That much does not count, in CSS pixels. */
const SLOP = 2;
// the same is true after it has not moved for this long
const REST = 90;
const TAP_TIME = 250;
// both fingers of a tap with two
const TWO_TIME = 350;
const TAP_MOVE = 10;
// how soon after a tap the next touch drags
const DRAG_GAP = 250;
// and how long it may rest before the button goes down anyway
const DRAG_HOLD = 200;
// what a cart needs to see the button go down where the drag starts
const SETTLE = 50;
const PAUSE_TIME = 50;

/** The right stick: how far it must be pushed, and cart pixels per second. */
export const DEAD_ZONE = 0.18;
const STICK_SLOW = 6;
const STICK_FAST = 200;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export class Trackpad {
  /**
   * @param {(x: number, y: number, buttons: number) => void} send
   * @param {{ speed?: () => number, onFeel?: () => void }} [options]
   *   onFeel is called when a tap clicks or a drag starts
   */
  constructor(send, { speed = () => 1, onFeel } = {}) {
    this.send = send;
    this.speed = speed;
    this.onFeel = onFeel;
    this.x = 64;
    this.y = 64;
    this.fingers = new Map();
    this.gesture = null;
    this.lastTap = -Infinity;
    this.count = 0; // for the names of clicks
    this.stickAt = null;
    // per button: who holds it, and a click that waits for its turn
    this.buttons = [LEFT_CLICK, RIGHT_CLICK].map((bit) => ({ bit, state: "up", holders: new Set(), next: null }));
  }

  get mask() {
    return this.buttons.reduce((mask, b) => (b.state === "down" ? mask | b.bit : mask), 0);
  }

  emit() {
    this.send(this.x, this.y, this.mask);
  }

  /** Where it is now, for a tap or a real mouse, which say that themselves. */
  place(x, y) {
    this.x = clamp(x, 0, MAX);
    this.y = clamp(y, 0, MAX);
  }

  moveBy(dx, dy) {
    this.place(this.x + dx, this.y + dy);
    this.emit();
  }

  // ----------------------------------------------------------------- fingers

  /** x and y in CSS pixels, time in milliseconds, like of a pointer event. */
  down(id, x, y, time) {
    const finger = { x, y, startX: x, startY: y, time, speed: 0, armed: false, drag: null };
    if (!this.fingers.size) {
      this.gesture = { since: time, count: 1, hasMoved: false };
      if (time - this.lastTap <= DRAG_GAP) finger.holdTimer = setTimeout(() => this.startDrag(finger), DRAG_HOLD);
    } else {
      this.gesture.count++;
      for (const other of this.fingers.values()) clearTimeout(other.holdTimer);
    }
    this.fingers.set(id, finger);
  }

  move(id, x, y, time) {
    const finger = this.fingers.get(id);
    if (!finger) return;
    if (Math.hypot(x - finger.startX, y - finger.startY) > TAP_MOVE) this.gesture.hasMoved = true;
    // only one finger moves the cursor, the one that has been there longest
    if (finger !== this.fingers.values().next().value) {
      Object.assign(finger, { x, y, time });
      return;
    }
    if (time - finger.time > REST) Object.assign(finger, { armed: false, speed: 0 });
    let dx = x - finger.x;
    let dy = y - finger.y;
    let distance = Math.hypot(dx, dy);
    if (!finger.armed) {
      // the point it rested at stays until it is left
      if (distance <= SLOP) {
        finger.time = Math.max(finger.time, time - REST);
        return;
      }
      const part = (distance - SLOP) / distance;
      [dx, dy, distance] = [dx * part, dy * part, distance - SLOP];
      finger.armed = true;
      if (finger.holdTimer && this.gesture.count === 1) this.startDrag(finger);
    }
    const now = (distance / clamp(time - finger.time, 8, 50)) * 1000;
    finger.speed = finger.speed ? (finger.speed + now) / 2 : now;
    Object.assign(finger, { x, y, time });
    const gain = gainAt(finger.speed) * this.speed();
    if (finger.drag?.isWaiting) {
      finger.drag.dx += dx * gain;
      finger.drag.dy += dy * gain;
    } else this.moveBy(dx * gain, dy * gain);
  }

  /** @param {boolean} [isCancelled] the system took the finger away, which is no tap */
  up(id, time, isCancelled = false) {
    const finger = this.fingers.get(id);
    if (!finger) return;
    this.fingers.delete(id);
    clearTimeout(finger.holdTimer);
    // the next finger starts where it is, without a jump
    const next = this.fingers.values().next().value;
    if (next) Object.assign(next, { armed: false, speed: 0 });
    if (finger.drag) {
      this.flush(finger.drag);
      this.release(LEFT_CLICK, finger.drag.id);
      return;
    }
    if (this.fingers.size) return;
    const { since, count, hasMoved } = this.gesture;
    if (isCancelled || hasMoved || count > 2 || time - since > (count === 2 ? TWO_TIME : TAP_TIME)) return;
    this.click(count === 2 ? RIGHT_CLICK : LEFT_CLICK);
    this.lastTap = count === 1 ? time : -Infinity;
  }

  startDrag(finger) {
    clearTimeout(finger.holdTimer);
    finger.holdTimer = null;
    if (finger.drag) return;
    finger.drag = { id: `drag${++this.count}`, dx: 0, dy: 0, isWaiting: true };
    this.press(LEFT_CLICK, finger.drag.id);
    this.onFeel?.();
    this.settle(finger.drag);
  }

  /** Moves of a drag wait until the cart has seen the button. */
  settle(drag) {
    const button = this.buttons[0];
    const isDown = () => button.state === "down" && button.holders.has(drag.id);
    const wait = isDown() ? button.since + SETTLE - Date.now() : SETTLE;
    // the tap before it may still be there
    drag.timer = setTimeout(() => (isDown() ? this.flush(drag) : this.settle(drag)), wait);
  }

  flush(drag) {
    clearTimeout(drag.timer);
    if (!drag.isWaiting) return;
    drag.isWaiting = false;
    if (drag.dx || drag.dy) this.moveBy(drag.dx, drag.dy);
  }

  // ----------------------------------------------------------------- buttons

  /** A click that is over at once, and still long enough for a cart to see. */
  click(bit) {
    const id = `tap${++this.count}`;
    this.press(bit, id);
    this.release(bit, id);
    this.onFeel?.();
  }

  press(bit, id) {
    const button = this.buttons[bit - 1];
    if (button.state === "up") {
      button.holders.add(id);
      this.push(button);
    } else if (button.state === "down" && button.holders.size) button.holders.add(id);
    // it has to be up in between. the newest click counts
    else (button.next ||= new Set()).add(id);
  }

  release(bit, id) {
    const button = this.buttons[bit - 1];
    button.next?.delete(id);
    if (button.holders.delete(id) && !button.holders.size && button.state === "down") this.lift(button);
  }

  push(button) {
    button.state = "down";
    button.since = Date.now();
    this.emit();
  }

  lift(button) {
    clearTimeout(button.timer);
    button.timer = setTimeout(
      () => {
        if (button.holders.size) return;
        button.state = "gap";
        this.emit();
        button.timer = setTimeout(() => {
          button.state = "up";
          if (!button.next) return;
          button.holders = button.next;
          button.next = null;
          this.push(button);
          if (!button.holders.size) this.lift(button);
        }, PAUSE_TIME);
      },
      Math.max(0, button.since + PRESS_TIME - Date.now()),
    );
  }

  // ------------------------------------------------------------------- stick

  /** The right stick, -1 to 1. Call often while it is read, also with 0. */
  stick(x, y, time) {
    const push = Math.hypot(x, y);
    if (push <= DEAD_ZONE) {
      this.stickAt = null;
      return;
    }
    const passed = this.stickAt === null ? 16 : clamp(time - this.stickAt, 0, 50);
    this.stickAt = time;
    const part = clamp((push - DEAD_ZONE) / (0.95 - DEAD_ZONE), 0, 1);
    const far = ((STICK_SLOW + (STICK_FAST - STICK_SLOW) * part ** 2.5) * passed) / 1000;
    this.moveBy((x / push) * far, (y / push) * far);
  }

  /** Lets go of everything. The cursor stays where it is. */
  reset() {
    const wasDown = this.mask;
    for (const finger of this.fingers.values()) {
      clearTimeout(finger.holdTimer);
      clearTimeout(finger.drag?.timer);
    }
    this.fingers.clear();
    for (const button of this.buttons) {
      clearTimeout(button.timer);
      Object.assign(button, { state: "up", holders: new Set(), next: null });
    }
    this.lastTap = -Infinity;
    this.stickAt = null;
    if (wasDown) this.emit();
  }
}
