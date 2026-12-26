/*
 * The looks of the touch buttons, for the controls themselves and the menu to
 * choose from. Classic is made of the classes here and in TouchControls.vue,
 * Pixel is drawn by pixelArt.js, all others are in style.css.
 */

/** In the order of the menu. The last four have the colours of well known gamepads. */
export const SKIN_NAMES = {
  classic: "Classic",
  glass: "Glass",
  pixel: "Pixel",
  outline: "Outline",
  shapes: "Shapes",
  gems: "Gems",
  "16bit": "16-bit",
  cube: "Cube",
};

// written out, or Tailwind leaves them out of the build
const COLORS = {
  shapes: "touch-color-shapes",
  gems: "touch-color-gems",
  "16bit": "touch-color-16bit",
  cube: "touch-color-cube",
};
/** For everything that is one shape: buttons, the joystick, Select and Start. */
export const skinClass = (skin) =>
  ({ glass: "touch-glass", outline: "touch-line" })[skin] || `touch-color ${COLORS[skin]}`;
/** For the D-pad. */
export const crossClass = (skin) =>
  ({ glass: "touch-glass-cross", outline: "touch-line-cross" })[skin] || `touch-color-cross ${COLORS[skin]}`;

export const CLASSIC_COLORS = {
  o: "bg-red-500/20 border-red-500/50",
  x: "bg-blue-500/20 border-blue-500/50",
};
/** Rewind and fast forward, in the looks that are not drawn or in style.css. */
export const CLASSIC_WIND = "border-white/15 bg-white/10 text-white/70 shadow-sm";
export const CLASSIC_WIND_PRESSED = "border-white/60 bg-white/60 text-black";
export const PIXEL_COLORS = {
  o: { face: "#ff004d", glint: "#ff77a8" },
  x: { face: "#29adff", glint: "#c2c3c7" },
};

export const GLYPH_SIZE = 7;
const pixelPath = (rows) =>
  rows.flatMap((row, y) => [...row].map((on, x) => (on === "#" ? `M${x} ${y}h1v1h-1z` : ""))).join("");
/** The letters, as pixels in a square of 7 by 7. */
export const GLYPHS = {
  o: pixelPath([" ##### ", "#######", "##   ##", "##   ##", "##   ##", "#######", " ##### "]),
  x: pixelPath(["##   ##", "### ###", " ##### ", "  ###  ", " ##### ", "### ###", "##   ##"]),
};
/** A mouse with its left or right button filled, 7 by 9. */
export const MOUSE_GLYPHS = {
  clickleft: pixelPath([" ##### ", "####  #", "####  #", "####  #", "#######", "#     #", "#     #", "#     #", " ##### "]),
  clickright: pixelPath([" ##### ", "#  ####", "#  ####", "#  ####", "#######", "#     #", "#     #", "#     #", " ##### "]),
};
/** << and >>, 9 by 7. */
export const WIND_GLYPHS = {
  rewind: pixelPath(["   ##  ##", "  ##  ## ", " ##  ##  ", "##  ##   ", " ##  ##  ", "  ##  ## ", "   ##  ##"]),
  fast: pixelPath(["##  ##   ", " ##  ##  ", "  ##  ## ", "   ##  ##", "  ##  ## ", " ##  ##  ", "##  ##   "]),
};
