/*
 * A game's cover flies between its card in the library and the square the game
 * runs in, so that both are seen to be the same thing. What flies is a copy on
 * top of everything, which takes no input: the screens underneath are already
 * the new ones.
 *
 * It moves with the Web Animations API, along the path of a spring worked out
 * beforehand. That goes on while the engine boots and keeps this thread busy,
 * and it can still turn around with the speed it has.
 */
import { isCalm } from "./spring";

// a cartridge picture is 160 x 205, and its label of 128 x 128 is at 16, 24
const CART = { width: 160, height: 205, x: 16, y: 24, label: 128 };
const FRAME = 1 / 60;
// how close counts as there: pixels for x and y, a part of its size for the scale
const PRECISION = [0.5, 0.5, 0.002];

/**
 * Where a spring is at every frame from `from`, which moves with `speed`, to `to`.
 * @param {number[]} from
 * @param {number[]} speed per second
 * @param {number[]} to
 * @returns {{ values: number[], speeds: number[] }[]}
 */
export function springPath(from, speed, to, { stiffness = 320, damping = 34, precision = PRECISION } = {}) {
  const values = [...from];
  const speeds = [...speed];
  const path = [{ values: [...values], speeds: [...speeds] }];
  const isThere = () =>
    to.every((t, i) => Math.abs(t - values[i]) < precision[i] && Math.abs(speeds[i]) < precision[i] * 20);
  while (!isThere() && path.length < 90) {
    for (let step = 0; step < 4; step++) {
      for (let i = 0; i < values.length; i++) {
        speeds[i] += ((stiffness * (to[i] - values[i]) - damping * speeds[i]) * FRAME) / 4;
        values[i] += (speeds[i] * FRAME) / 4;
      }
    }
    path.push({ values: [...values], speeds: [...speeds] });
  }
  path.push({ values: [...to], speeds: to.map(() => 0) });
  return path;
}

const transformOf = ([x, y, scale]) => `translate3d(${x}px, ${y}px, 0) scale(${scale})`;

/** From how it looks now, so that something else can take over at any time. */
function fade(el, to, duration = 200, delay = 0) {
  if (!el) return Promise.resolve();
  const from = getComputedStyle(el).opacity;
  el.getAnimations().forEach((a) => a.id === "fade" && a.cancel());
  const animation = el.animate([{ opacity: from }, { opacity: to }], { duration, delay, fill: "both", easing: "ease-out" });
  animation.id = "fade";
  return animation.finished.catch(() => {});
}

const element = (style, parent) => {
  const el = document.createElement("div");
  el.style.cssText = style;
  parent?.append(el);
  return el;
};
const picture = (src, style, parent) => {
  const img = document.createElement("img");
  Object.assign(img, { src, alt: "", draggable: false });
  img.style.cssText = `position:absolute;max-width:none;${style}`;
  parent.append(img);
  return img;
};

/** The label of a cart picture, filling a square of `side` pixels. */
function label(src, side, parent, style = "") {
  const k = side / CART.label;
  const window = element(`position:absolute;width:${side}px;height:${side}px;overflow:hidden;${style}`, parent);
  if (src) {
    picture(src, `width:${CART.width * k}px;height:${CART.height * k}px;left:${-CART.x * k}px;top:${-CART.y * k}px;image-rendering:pixelated`, window);
  }
  return window;
}

class Ghost {
  /**
   * @param {DOMRect} square where the game is
   * @param {string} id its cart
   * @param {string|null} cover
   * @param {string|null} face only its label, if there is a picture of that
   */
  constructor(square, id, cover, face = null) {
    this.id = id;
    this.square = square;
    const k = (this.k = square.width / CART.label);
    this.el = element(
      `position:fixed;left:0;top:0;width:${CART.width * k}px;height:${CART.height * k}px;z-index:60;pointer-events:none;transform-origin:0 0`,
    );
    this.el.dataset.flight = "";
    this.el.setAttribute("aria-hidden", "true");
    this.plastic = cover ? picture(cover, "left:0;top:0;width:100%;height:100%", this.el) : null;
    this.label = label(face ? null : cover, square.width, this.el, `left:${CART.x * k}px;top:${CART.y * k}px`);
    if (face) picture(face, "inset:0;width:100%;height:100%;image-rendering:pixelated", this.label);
    this.path = [{ values: this.atSquare(), speeds: [0, 0, 0] }];
    this.animation = null;
    this.card = null;
    document.body.append(this.el);
    this.drop = () => this.remove();
    window.addEventListener("resize", this.drop);
  }

  atSquare() {
    return [this.square.x - CART.x * this.k, this.square.y - CART.y * this.k, 1];
  }

  /** The same place as the picture of a card, which covers it. */
  atCard(rect) {
    const fit = Math.max(rect.width / CART.width, rect.height / CART.height);
    return [rect.x + (rect.width - CART.width * fit) / 2, rect.y + (rect.height - CART.height * fit) / 2, fit / this.k];
  }

  /** The same place as a picture of only the label. */
  atFace(rect) {
    const fit = rect.width / CART.label;
    return [rect.x - CART.x * fit, rect.y - CART.y * fit, fit / this.k];
  }

  get now() {
    // not currentTime: that stands still while the engine keeps this thread busy,
    // and the picture goes on
    const { startTime, currentTime } = this.animation || {};
    const elapsed = startTime != null ? performance.now() - startTime : (currentTime ?? 0);
    const frame = Math.round(Math.max(0, elapsed) / 1000 / FRAME);
    return this.path[Math.min(frame, this.path.length - 1)];
  }

  place(values) {
    this.path = [{ values, speeds: [0, 0, 0] }];
    this.el.style.transform = transformOf(values);
  }

  /** @returns {Promise<boolean>} true once there, false if something else came first */
  fly(to) {
    const { values, speeds } = this.now;
    this.animation?.cancel();
    this.path = springPath(values, speeds, to);
    this.el.style.transform = transformOf(to);
    this.animation = this.el.animate(
      this.path.map((frame) => ({ transform: transformOf(frame.values) })),
      { duration: (this.path.length - 1) * FRAME * 1000 },
    );
    return this.animation.finished.then(() => true, () => false);
  }

  /** The card it comes from or goes to is not there twice. */
  hide(card) {
    this.show();
    this.card = card;
    if (card) card.style.visibility = "hidden";
  }

  show() {
    if (this.card) this.card.style.visibility = "";
    this.card = null;
  }

  remove() {
    this.show();
    window.removeEventListener("resize", this.drop);
    this.el.remove();
    if (current === this) current = null;
    this.onRemove?.();
  }
}

/** @type {Ghost|null} */
let current = null;
// the card that was tapped, until the game's screen is there
let origin = null;

const find = (root, id) => root.querySelector(`[data-game="${CSS.escape(id)}"]`);
/** The picture of a game may be stretched, a cover never is. */
function squareIn(stage) {
  const { x, y, width, height } = stage.getBoundingClientRect();
  const side = Math.min(width, height);
  return new DOMRect(x + (width - side) / 2, y + (height - side) / 2, side, side);
}
/** Null if it cannot be seen, for example scrolled away. */
function visibleRect(el) {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  const middle = rect.y + rect.height / 2;
  return rect.width && middle > 0 && middle < window.innerHeight ? rect : null;
}

export const flight = {
  /** Remembers where a game is opened from. */
  from(id) {
    const card = find(document, id);
    const rect = visibleRect(card);
    origin = rect ? { id, card, rect, at: performance.now() } : null;
  },

  /** The same for a game that was only added now, from where its label was seen. */
  fromFace(id, face, rect) {
    origin = rect?.width ? { id, face, rect, at: performance.now() } : null;
  },

  /**
   * To the game's square: from its card, or gently from the middle.
   * @param {Element} stage the square
   * @returns {Promise<void>|null} once it has landed. null if nothing flies
   */
  arrive(stage, id, cover) {
    const from = origin?.id === id && performance.now() - origin.at < 1000 ? origin : null;
    origin = null;
    current?.remove();
    if (isCalm() || (!cover && !from)) return null;
    const ghost = (current = new Ghost(squareIn(stage), id, cover, from?.face));
    const there = ghost.atSquare();
    if (from?.face) {
      ghost.place(ghost.atFace(from.rect));
      if (ghost.plastic) fade(ghost.plastic, 0, 0);
    } else if (from) {
      ghost.hide(from.card);
      ghost.place(ghost.atCard(from.rect));
      // the name on the card, which the flying cover leaves behind
      const name = from.card.querySelector("[data-name]")?.cloneNode(true);
      if (name) {
        const [x, y, scale] = ghost.atCard(from.rect);
        const holder = element(
          `position:absolute;left:${(from.rect.x - x) / scale}px;top:${(from.rect.y - y) / scale}px;width:${from.rect.width}px;height:${from.rect.height}px;transform-origin:0 0;transform:scale(${1 / scale})`,
          ghost.el,
        );
        holder.append(name);
        fade(holder, 0, 70);
      }
    } else {
      const small = 0.9;
      const grow = (ghost.square.width * (1 - small)) / 2;
      ghost.place([there[0] + grow + CART.x * ghost.k * (1 - small), there[1] + grow + CART.y * ghost.k * (1 - small), small]);
      ghost.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    }
    // only the label stays, the rest of the cartridge falls away as it lands
    fade(ghost.plastic, 0, 200, 110);
    return new Promise((resolve) => {
      ghost.onRemove = resolve;
      ghost.fly(there);
      // nearly there: the real picture is shown below, and the copy fades. Where
      // controls lie on the picture, they come through instead of popping up
      const nearly = (ghost.path.length - 1) * FRAME * 1000 * 0.6;
      setTimeout(() => {
        if (current !== ghost || ghost.isLeaving) return;
        resolve();
        ghost.isFading = true;
        fade(ghost.el, 0, 170).then(() => !ghost.isLeaving && ghost.remove());
      }, nearly);
    });
  },

  /** The game runs: whatever is left of the flight goes, while it goes on. */
  ready() {
    const ghost = current;
    if (ghost && !ghost.isLeaving && !ghost.isFading) fade(ghost.el, 0, 200).then(() => !ghost.isLeaving && ghost.remove());
  },

  /**
   * The game is left. Its last picture stays in the square until `home` or
   * `drop` takes it away. If it still flies there, that is what turns around.
   * @param {Element} stage
   * @param {HTMLCanvasElement|null} last 128 x 128
   */
  depart(stage, id, cover, last) {
    if (isCalm()) return current?.remove();
    let ghost = current;
    if (ghost?.isLeaving) return;
    if (ghost && ghost.id === id) {
      ghost.fly(ghost.now.values);
      fade(ghost.el, 1, 80);
    } else {
      ghost?.remove();
      if (!cover && !last) return;
      ghost = current = new Ghost(squareIn(stage), id, cover);
      ghost.place(ghost.atSquare());
      if (ghost.plastic) fade(ghost.plastic, 0, 0);
      if (last) {
        last.style.cssText = "position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated";
        ghost.label.append(last);
        ghost.last = last;
      }
    }
    ghost.isLeaving = true;
    // in case no screen ever asks for it
    setTimeout(() => ghost.remove(), 1500);
  },

  /** Back into its card, or down and away if that cannot be seen. */
  home(library) {
    const ghost = current;
    if (!ghost?.isLeaving) return;
    const card = find(library, ghost.id);
    const rect = visibleRect(card);
    if (!rect) return flight.drop();
    ghost.hide(card);
    fade(ghost.plastic, 1, 200, 40);
    fade(ghost.last, 0, 160);
    ghost.fly(ghost.atCard(rect)).then((isThere) => {
      if (!isThere || current !== ghost) return;
      ghost.show();
      fade(ghost.el, 0, 120).then(() => ghost.remove());
    });
  },

  drop() {
    const ghost = current;
    if (!ghost?.isLeaving) return;
    const [x, y, scale] = ghost.now.values;
    const shrink = 0.85;
    const size = ghost.square.width * scale * (1 - shrink);
    ghost.fly([x + size / 2 + CART.x * ghost.k * scale * (1 - shrink), y + size, scale * shrink]);
    fade(ghost.el, 0, 220).then(() => ghost.remove());
  },

  /**
   * Another game in place of this one: the old picture leaves to one side and
   * the cover of the new one comes from the other.
   * @param {Element} stage the square
   * @param {1|-1} direction 1 for the next one
   */
  swap(stage, last, cover, direction) {
    stage.querySelectorAll("[data-swap]").forEach((el) => el.remove());
    if (isCalm()) return;
    const side = stage.getBoundingClientRect().width;
    const clip = element("position:absolute;inset:0;overflow:hidden;pointer-events:none;background:#000", stage);
    clip.dataset.swap = "";
    clip.setAttribute("aria-hidden", "true");
    const options = { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" };
    const slide = (el, from, to) =>
      el.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], options);
    if (last) {
      last.style.cssText = "position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated";
      clip.append(last);
      slide(last, 0, -direction * side);
    }
    slide(label(cover, side, clip), direction * side, 0).finished.then(
      () => clip.remove(),
      () => {},
    );
  },
};

/** A copy of what is on screen. Cheap: the picture is 128 x 128. */
export function grab(source) {
  if (!source) return null;
  const copy = document.createElement("canvas");
  copy.width = copy.height = 128;
  copy.getContext("2d").drawImage(source, 0, 0, 128, 128);
  return copy;
}
