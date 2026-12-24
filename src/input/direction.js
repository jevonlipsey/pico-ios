import { PicoButton } from "./buttons";

const { LEFT, RIGHT, UP, DOWN } = PicoButton;

// half of the angle each direction covers. up and left lean away from each
// other, because thumbs reach the corner between them by accident
const SECTORS = [
  { mask: RIGHT, center: 0, before: 32.5, after: 32.5 },
  { mask: DOWN, center: 90, before: 32.5, after: 32.5 },
  { mask: LEFT, center: 180, before: 32.5, after: 30 },
  { mask: UP, center: 270, before: 30, after: 32.5 },
];
// the current direction is a little sticky, so it does not flicker at borders
const STICKY = 5;

const isDiagonal = (mask) => (mask & (LEFT | RIGHT)) !== 0 && (mask & (UP | DOWN)) !== 0;

/**
 * Direction bits for a thumb that is dx, dy away from the middle.
 * @param {number} current what is held now
 */
export function directionOf(dx, dy, current = 0) {
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  for (const { mask, center, before, after } of SECTORS) {
    const extra = current === mask ? STICKY : isDiagonal(current) ? -STICKY : 0;
    // signed distance, across 0
    const distance = ((angle - center + 540) % 360) - 180;
    if (distance >= -(before + extra) && distance <= after + extra) return mask;
  }
  return (angle < 180 ? DOWN : UP) | (angle < 90 || angle > 270 ? RIGHT : LEFT);
}
