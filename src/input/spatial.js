/** How far apart two ranges are, 0 if they overlap. */
const gap = (a1, a2, b1, b2) => Math.max(0, b1 - a2, a1 - b2);

/**
 * Picks what is next to `from` in a direction, like a person would expect.
 * @param {DOMRect} from
 * @param {DOMRect[]} rects
 * @param {"nav-up"|"nav-down"|"nav-left"|"nav-right"} direction
 * @returns {number} index in rects, or -1
 */
export function nextIn(from, rects, direction) {
  const vertical = direction === "nav-up" || direction === "nav-down";
  const forward = direction === "nav-down" || direction === "nav-right";
  const [start, end, side1, side2] = vertical
    ? ["top", "bottom", "left", "right"]
    : ["left", "right", "top", "bottom"];
  const middle = (r) => (r[side1] + r[side2]) / 2;

  let best = -1;
  let bestScore = Infinity;
  rects.forEach((rect, i) => {
    const distance = forward ? rect[start] - from[end] : from[start] - rect[end];
    // focused things are drawn a bit larger, so allow some overlap
    const size = Math.min(rect[end] - rect[start], from[end] - from[start]);
    if (distance < -size / 2) return;
    const aside = gap(from[side1], from[side2], rect[side1], rect[side2]);
    // left and right stay in the row
    if (!vertical && aside > 0) return;
    const score = Math.max(0, distance) + aside * 2 + Math.abs(middle(rect) - middle(from)) * 0.2;
    if (score < bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}
