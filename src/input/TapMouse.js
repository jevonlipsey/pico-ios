/*
 * Turns taps on the picture into clicks a cart can see. The engine looks at the
 * mouse once a frame, and many carts only run 30 times a second, so:
 * - the position goes first, or the click lands where the last one was
 * - the button stays down for a few frames, however quick the finger was
 */
// also how long a second finger has to join, for the other button
export const AIM_TIME = 70;
export const PRESS_TIME = 100;
const PAUSE_TIME = 50;

export class TapMouse {
  /** @param {(x: number, y: number, buttons: number) => void} send */
  constructor(send) {
    this.send = send;
    this.taps = []; // the first one is being sent
    this.timer = null;
  }

  /**
   * @param {number} button 1 left, 2 right
   * @param {boolean} [hasOther] a second finger presses the other button
   */
  down(id, x, y, button, hasOther = false) {
    const last = this.taps[this.taps.length - 1];
    if (last && !last.isUp) {
      if (hasOther && !last.isPressed && !last.isDouble) {
        last.button = 3 - last.button;
        last.isDouble = true;
      }
      return;
    }
    // when tapping faster than the cart can see, the newest one counts
    if (this.taps.length > 1) this.taps.pop();
    this.taps.push({ id, x, y, button, isUp: false, isPressed: false, isDouble: false });
    if (this.taps.length === 1) this.aim();
  }

  move(id, x, y) {
    const tap = this.taps.find((other) => other.id === id && !other.isUp);
    if (!tap) return;
    Object.assign(tap, { x, y });
    if (tap === this.taps[0]) this.send(x, y, tap.isPressed ? tap.button : 0);
  }

  up(id) {
    const tap = this.taps.find((other) => other.id === id && !other.isUp);
    if (!tap) return;
    tap.isUp = true;
    if (tap === this.taps[0] && tap.isPressed) this.releaseIn(PRESS_TIME - (Date.now() - tap.since));
  }

  /** Lets go of everything, for example when the game is paused. */
  reset() {
    clearTimeout(this.timer);
    const [tap] = this.taps;
    this.taps = [];
    if (tap) this.send(tap.x, tap.y, 0);
  }

  aim() {
    const [tap] = this.taps;
    this.send(tap.x, tap.y, 0);
    this.timer = setTimeout(() => {
      tap.isPressed = true;
      tap.since = Date.now();
      this.send(tap.x, tap.y, tap.button);
      if (tap.isUp) this.releaseIn(PRESS_TIME);
    }, AIM_TIME);
  }

  releaseIn(time) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const tap = this.taps.shift();
      this.send(tap.x, tap.y, 0);
      // the cart has to see it up before the next one
      if (this.taps.length) this.timer = setTimeout(() => this.aim(), PAUSE_TIME);
    }, Math.max(0, time));
  }
}
