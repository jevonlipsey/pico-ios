/*
 * The "Pixel" look of the touch controls. Paths are in CSS pixels and made of
 * whole ones, so the edges are sharp at whatever size a control has. A `cell`
 * is one pixel of the art.
 */

const rect = (x, y, width, height) => `M${x} ${y}h${width}v${height}h${-width}z`;

/** A circle in steps, the same on every side. `at` moves it right and down. */
export function disc(size, cell, at = 0) {
  const radius = size / 2;
  const rows = Math.floor(radius / cell);
  let path = "";
  for (let row = 0; row < rows; row++) {
    const dy = radius - (row + 0.5) * cell;
    const inset = Math.round((radius - Math.sqrt(radius * radius - dy * dy)) / cell) * cell;
    for (const y of [row * cell, size - (row + 1) * cell]) path += rect(at + inset, at + y, size - 2 * inset, cell);
  }
  const rest = size - 2 * rows * cell;
  return rest ? path + rect(at, at + rows * cell, size, rest) : path;
}

/** A button: black rim, flat face and a glint at the top left. */
export function pixelButton(size, cell) {
  const glint = Math.round((size * 0.22) / cell) * cell;
  return {
    size,
    rim: disc(size, cell),
    face: disc(size - 2 * cell, cell, cell),
    glint: rect(glint + cell, glint, 2 * cell, cell) + rect(glint, glint + cell, cell, 2 * cell),
  };
}

/** The cross, one face per direction so that each can light up. */
export function pixelDpad(width) {
  const size = Math.round(width);
  const cell = Math.max(2, Math.round(size / 36));
  const side = Math.round(size * 0.34);
  const arm = size - 2 * side;
  const inner = arm - 2 * cell;
  const near = cell;
  const far = size - cell - side;
  const across = side + cell;
  // an arrow of three rows, pointing away from the middle
  const middle = Math.floor(size / 2);
  const tip = Math.round(side * 0.3);
  const rows = [1, 2, 3].map((row) => ({ from: tip + (row - 1) * cell, half: row * cell }));
  const arrow = (place) => rows.map(({ from, half }) => rect(...place(from, half))).join("");
  return {
    size,
    rim:
      rect(side, cell, arm, size - 2 * cell) +
      rect(across, 0, inner, size) +
      rect(cell, side, size - 2 * cell, arm) +
      rect(0, across, size, inner),
    middle: rect(across, across, inner, inner),
    arms: {
      up: { face: rect(across, near, inner, side), arrow: arrow((from, half) => [middle - half, from, 2 * half, cell]) },
      down: {
        face: rect(across, far, inner, side),
        arrow: arrow((from, half) => [middle - half, size - from - cell, 2 * half, cell]),
      },
      left: { face: rect(near, across, side, inner), arrow: arrow((from, half) => [from, middle - half, cell, 2 * half]) },
      right: {
        face: rect(far, across, side, inner),
        arrow: arrow((from, half) => [size - from - cell, middle - half, cell, 2 * half]),
      },
    },
  };
}

/** The joystick: a ring, and the knob on it. */
export function pixelStick(width) {
  const size = Math.round(width);
  const cell = Math.max(2, Math.round(size / 36));
  const knob = Math.round(size / 3);
  const inset = (steps) => disc(size - 2 * steps * cell, cell, steps * cell);
  return {
    size,
    base: [inset(0), inset(1), inset(2), inset(3)],
    knob: pixelButton(knob, cell),
    offset: Math.round((size - knob) / 2),
  };
}

/** Select and start have one size. */
const capsule = (width, height, cell, at) =>
  rect(at + 2 * cell, at, width - 4 * cell, height) +
  rect(at + cell, at + cell, width - 2 * cell, height - 2 * cell) +
  rect(at, at + 2 * cell, width, height - 4 * cell);

/** Rewind and fast forward, like a shoulder button: round at the outer top corner. */
export function pixelShoulder(width, height, cell, isRight) {
  const shape = (inset) => {
    const [w, h] = [width - 2 * inset, height - 2 * inset];
    const radius = Math.round((height * 0.6) / cell) * cell - inset;
    let path = "";
    for (let y = 0; y < h; y += cell) {
      const tall = Math.min(cell, h - y);
      const dy = Math.max(0, radius - y - cell / 2);
      const outer = Math.round((radius - Math.sqrt(radius * radius - dy * dy)) / cell) * cell;
      // the other three are only cut
      const isEnd = y < cell || y + cell >= h;
      const [near, far] = [Math.max(outer, isEnd ? cell : 0), isEnd ? cell : 0];
      path += rect(inset + (isRight ? far : near), inset + y, w - near - far, tall);
    }
    return path;
  };
  return { rim: shape(0), face: shape(cell) };
}

/** The trackpad: all corners round, with a rim and an edge around its face. */
export function pixelPad(width, height, cell = 2) {
  const radius = 9 * cell;
  const shape = (inset) => {
    const [w, h] = [width - 2 * inset, height - 2 * inset];
    let path = "";
    for (let y = 0; y < h; y += cell) {
      const tall = Math.min(cell, h - y);
      const dy = Math.max(0, radius - inset - Math.min(y, h - y - tall) - cell / 2);
      const near = Math.round((radius - inset - Math.sqrt((radius - inset) ** 2 - dy * dy)) / cell) * cell;
      path += rect(inset + near, inset + y, w - 2 * near, tall);
    }
    return path;
  };
  return { width, height, rim: shape(0), edge: shape(cell), face: shape(2 * cell) };
}

export const PIXEL_PILL = { width: 48, height: 16, rim: capsule(48, 16, 2, 0), face: capsule(44, 12, 2, 2) };
