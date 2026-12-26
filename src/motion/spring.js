/*
 * Movement that follows a finger, or starts where something else ended. For
 * everything that only goes from one state to another, use the springs in
 * style.css, they do not need JavaScript.
 */
const calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

/** True if the system asks for less movement. Fade then, or do nothing. */
export const isCalm = () => !!calm?.matches;

/**
 * A number that moves to where it is told, like on a spring. A new target while
 * it moves keeps its speed, so nothing ever jumps.
 */
export class Spring {
  /**
   * @param {number} value
   * @param {(value: number) => void} onStep once per frame. Style things there,
   *   do not go through Vue
   * @param {{ stiffness?: number, damping?: number, precision?: number }} [options] the
   *   default does not overshoot. A damping of 24 does a little. precision is
   *   how close counts as there, 0.1 fits pixels
   */
  constructor(value, onStep, { stiffness = 320, damping = 34, precision = 0.1 } = {}) {
    Object.assign(this, { value, target: value, velocity: 0, onStep, stiffness, damping, precision });
    this.frame = 0;
    this.last = 0;
    this.whenThere = null;
    this.tick = this.tick.bind(this);
  }

  get isMoving() {
    return !!this.frame;
  }

  /** Without moving, for example while a finger holds it. */
  set(value) {
    this.stop();
    this.value = this.target = value;
    this.onStep(value);
  }

  /**
   * @param {number} [velocity] per second, of the finger that let go
   * @returns {Promise<boolean>} true once there, false if something else came first
   */
  to(target, velocity = this.velocity) {
    this.whenThere?.(false);
    this.target = target;
    this.velocity = velocity;
    if (isCalm()) this.finish();
    if (this.value === target && !this.velocity) return Promise.resolve(true);
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
    return new Promise((resolve) => (this.whenThere = resolve));
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.velocity = 0;
    this.whenThere?.(false);
    this.whenThere = null;
  }

  finish() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.velocity = 0;
    this.value = this.target;
    this.onStep(this.value);
    this.whenThere?.(true);
    this.whenThere = null;
  }

  tick(now) {
    // after a pause it goes on where it was, instead of being there already
    let left = Math.min(0.064, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    for (; left > 0; left -= 0.004) {
      const time = Math.min(left, 0.004);
      this.velocity += (this.stiffness * (this.target - this.value) - this.damping * this.velocity) * time;
      this.value += this.velocity * time;
    }
    if (Math.abs(this.target - this.value) < this.precision && Math.abs(this.velocity) < this.precision * 20) return this.finish();
    this.frame = requestAnimationFrame(this.tick);
    this.onStep(this.value);
  }
}
