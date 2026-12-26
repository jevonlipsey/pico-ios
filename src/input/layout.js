/*
 * Where the touch controls are. The player can move them, so every control is
 * placed by its middle, in fractions of the area they are in.
 */
/** "dpad" belongs to the first player on the screen, "p3.dpad" to player 3. */
export const controlName = (name, index, player) => (index ? `p${player + 1}.${name}` : name);

/** Share of the space for O and X that one of them takes. */
const BUTTON = 0.48;
/** The right one is a bit higher. Which letter is where depends on the settings. */
const actionButtons = ({ x, y, size }) => {
  const place = { width: size * BUTTON, height: size * BUTTON };
  const aside = size * (0.5 - 0.02 - BUTTON / 2);
  return { upper: { x: x + aside, y: y - aside, ...place }, lower: { x: x - aside, y: y + aside, ...place } };
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Rewind and fast forward: far from everything else, but not where the screen is round. */
const corners = (width, height, size, inset) => {
  const place = { y: height - 4 - 21, width: size, height: 42 };
  return { rewind: { x: inset + size / 2, ...place }, fast: { x: width - inset - size / 2, ...place } };
};
const CORNERS = ["rewind", "fast"];

/** Middle and size of each control in pixels, before the player moved it. */
function defaults(width, height, isPortrait) {
  const small = { width: 64, height: 44 };
  if (isPortrait) {
    const size = clamp(Math.min(width * 0.42, height * 0.52), 110, 190);
    const inset = Math.max(size / 2 + 16, width * 0.25);
    const y = clamp(height * 0.42, size / 2, height - size / 2 - 60);
    const low = Math.min(height - 26, y + size / 2 + 70);
    return {
      dpad: { x: inset, y, width: size, height: size },
      ...actionButtons({ x: width - inset, y, size }),
      menu: { x: width / 2 - 44, y: low, ...small },
      start: { x: width / 2 + 44, y: low, ...small },
      ...corners(width, height, 54, 14),
    };
  }
  const size = clamp(Math.min(height * 0.36, width * 0.2), 96, 180);
  const inset = size / 2 + 8;
  const y = height - size / 2 - 64;
  return {
    dpad: { x: inset, y, width: size, height: size },
    ...actionButtons({ x: width - inset, y, size }),
    menu: { x: inset, y: height - 26, ...small },
    start: { x: width - inset, y: height - 26, ...small },
    // next to select and start
    ...corners(width, height, clamp(inset - 32 - 4, 30, 42), 0),
  };
}

/**
 * More players get rows above the first one, which has the menu buttons.
 * With two people at a small screen everything gets smaller.
 */
function defaultsForAll(width, height, isPortrait, players) {
  const places = defaults(width, height, isPortrait);
  if (players.length < 2) return places;
  const free = height - 56;
  const row = free / players.length;
  const size = Math.min(places.dpad.width, row * 0.92, width * 0.42);
  players.forEach((player, index) => {
    const y = free - row * (index + 0.5);
    const inset = isPortrait ? Math.max(size / 2 + 12, width * 0.22) : size / 2 + 8;
    places[controlName("dpad", index, player)] = { x: inset, y, width: size, height: size };
    const { upper, lower } = actionButtons({ x: width - inset, y, size });
    places[controlName("upper", index, player)] = upper;
    places[controlName("lower", index, player)] = lower;
  });
  for (const pill of [places.menu, places.start]) pill.y = height - 26;
  return places;
}

/**
 * @param {Record<string, {x?: number, y?: number, scale?: number}>} moved
 * @param {number[]} players who plays on this screen, 0 to 7
 * @param {string[]} corners which of "rewind" and "fast" there are
 * @returns {Record<string, {x, y, width, height, scale}>} in pixels, always
 *   completely inside the area
 */
export function placeControls(width, height, isPortrait, moved = {}, players = [0], corners = []) {
  const places = defaultsForAll(width, height, isPortrait, players);
  for (const name of CORNERS) if (!corners.includes(name)) delete places[name];
  for (const [name, place] of Object.entries(places)) {
    const { x, y, scale = 1 } = moved[name] || {};
    place.scale = clamp(scale, 0.6, 1.6);
    place.width *= place.scale;
    place.height *= place.scale;
    if (Number.isFinite(x)) place.x = x * width;
    if (Number.isFinite(y)) place.y = y * height;
    place.x = clamp(place.x, place.width / 2, Math.max(place.width / 2, width - place.width / 2));
    place.y = clamp(place.y, place.height / 2, Math.max(place.height / 2, height - place.height / 2));
  }
  // these are newer than some layouts, where something else may be in the corner
  for (const name of corners) if (!moved[name]) giveWay(places, name);
  return places;
}

const overlap = (a, b) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2;

/** Moves a control up until nothing is below it. It stays if there is no such place. */
function giveWay(places, name) {
  const { [name]: place, ...rest } = places;
  const others = Object.values(rest);
  for (let y = place.y; y >= place.height / 2; y -= 6) {
    if (others.some((other) => overlap({ ...place, y }, other))) continue;
    place.y = y;
    return;
  }
}

/** Wide and low screens get the controls on top of the game, at the sides. */
export const isPortraitLayout = (width, height) => width / height <= 0.75 && height > 570;
