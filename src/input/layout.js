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

// rewind and fast forward are like shoulder buttons: at the top, wide and flat
const INSET = { portrait: 18, landscape: 8 }; // to the side, in line with the directions
const BELOW = 10; // to the top, or the picture above
const EDGE = 4; // to both where it is tight
const APART = 10; // to other controls, and to the picture where it is beside them
const LARGEST = 84;
/** Still easy to hit, there is more around it that counts. Smaller only happens where nothing else fits. */
const SMALLEST = { width: 56, height: 24 };
const TINY = { width: 40, height: 24 };
const STEP = 4;

// touching exactly is apart, whatever the rounding
const isApart = (a, b, gap) =>
  Math.abs(a.x - b.x) > (a.width + b.width) / 2 + gap - 0.01 || Math.abs(a.y - b.y) > (a.height + b.height) / 2 + gap - 0.01;

/** All sizes between two, the largest first. */
function* sizes(from, to) {
  const all = [];
  for (let height = from.height; height >= to.height; height -= 2) {
    // flat, or it does not look like one
    for (let width = from.width; width >= Math.max(to.width, height * 1.6); width -= STEP) all.push({ width, height });
  }
  yield* all.sort((a, b) => b.width * b.height - a.width * a.height);
}

/**
 * Finds room for the shoulder buttons `names`, without moving anything else.
 * They mirror each other if both have to be placed.
 */
function placeShoulders(area, names, others, { picture, top = 0 }, isTiny = false) {
  const { width, height, isPortrait } = area;
  const start = top + BELOW;
  const inset = isPortrait ? INSET.portrait : INSET.landscape;
  const usual = Math.round(clamp(isPortrait ? width * 0.162 : height * 0.18, 64, LARGEST));
  const wanted = isTiny ? TINY : { width: usual, height: Math.max(SMALLEST.height, Math.round(usual * 0.36)) };
  const mirrored = (place) => ({ ...place, x: width - place.x });
  // everything is thought of on the left side
  const inTheWay = names.flatMap((name) => (name === "fast" ? others.map(mirrored) : others));
  const pictures = picture ? names.map((name) => (name === "fast" ? mirrored(picture) : picture)) : [];
  const fits = (place, gap) =>
    inTheWay.every((other) => isApart(place, other, gap)) && pictures.every((other) => isApart(place, other, Math.min(gap, EDGE)));
  const at = (size, left, y) => ({ x: left + size.width / 2, y: y + size.height / 2, ...size });

  const inCorner = (gap) => {
    for (const size of sizes(wanted, SMALLEST)) if (fits(at(size, inset, start), gap)) return at(size, inset, start);
    return null;
  };
  /** The closest place to the corner on its side of the screen. */
  const nearby = (smallest, gap) => {
    let best = null;
    // the closest one touches something at its left and at its top
    const lefts = [EDGE, inset, ...[...inTheWay, ...pictures].map((other) => other.x + other.width / 2 + gap)].sort((a, b) => a - b);
    const tops = [top + EDGE, start, ...[...inTheWay, ...pictures].map((other) => other.y + other.height / 2 + gap)].sort((a, b) => a - b);
    for (const size of sizes(wanted, smallest)) {
      for (const y of tops) {
        if (y < top + EDGE || y > height - size.height) continue;
        for (const left of lefts) {
          if (left < EDGE || left > width / 2 - size.width - EDGE) continue;
          const cost = Math.abs(y - start) + Math.abs(left - inset) * 3 + (wanted.width - size.width) + (wanted.height - size.height) * 4;
          if (best && cost >= best.cost) continue;
          const place = at(size, left, y);
          if (fits(place, gap)) best = { ...place, cost };
        }
      }
    }
    return best;
  };
  const found = inCorner(APART) || inCorner(APART / 2) || nearby(SMALLEST, APART) || nearby(TINY, APART / 2) || nearby(TINY, 3);
  if (!found) {
    // both sides at once is asking for more than each alone
    if (names.length > 1) return Object.assign({}, ...names.map((name) => placeShoulders(area, [name], others, { picture, top })));
    // On top of the picture, like everything else is then. If the others only
    // fill the sides, as little of it as possible.
    if (picture) return placeShoulders(area, names, others, { top }, picture.x - picture.width / 2 > TINY.width);
  }
  const { x, y, ...size } = found || at(TINY, EDGE, start);
  const place = { x, y, width: size.width, height: size.height };
  return Object.fromEntries(names.map((name) => [name, name === "fast" ? mirrored(place) : place]));
}

/** The smallest and the largest that the player can make a control. */
export const SCALES = [0.4, 1.6];

/** Where the player moved it, and how large. */
function applyMove(place, { x, y, scale = 1 } = {}, width, height) {
  place.scale = clamp(scale, ...SCALES);
  place.width *= place.scale;
  place.height *= place.scale;
  if (Number.isFinite(x)) place.x = x * width;
  if (Number.isFinite(y)) place.y = y * height;
  place.x = clamp(place.x, place.width / 2, Math.max(place.width / 2, width - place.width / 2));
  place.y = clamp(place.y, place.height / 2, Math.max(place.height / 2, height - place.height / 2));
}

/**
 * @param {Record<string, {x?: number, y?: number, scale?: number}>} moved
 * @param {number[]} players who plays on this screen, 0 to 7
 * @param {string[]} shoulders which of "rewind" and "fast" there are
 * @param {{ picture?: {x, y, width, height}, top?: number }} space where the
 *   game is, by its middle, and how much of the top is not free
 * @returns {Record<string, {x, y, width, height, scale}>} in pixels, always
 *   completely inside the area
 */
export function placeControls(width, height, isPortrait, moved = {}, players = [0], shoulders = [], space = {}) {
  const places = defaultsForAll(width, height, isPortrait, players);
  for (const [name, place] of Object.entries(places)) applyMove(place, moved[name], width, height);

  // these are newer than some layouts, so they take what is left
  const isMoved = (name) => Number.isFinite(moved[name]?.x) && Number.isFinite(moved[name]?.y);
  const others = Object.values(places);
  const area = { width, height, isPortrait };
  const own = shoulders.filter(isMoved);
  const mine = own.length ? placeShoulders(area, own, [], space) : {};
  for (const name of own) applyMove(mine[name], moved[name], width, height);
  const rest = shoulders.filter((name) => !isMoved(name));
  if (rest.length) Object.assign(mine, placeShoulders(area, rest, [...others, ...Object.values(mine)], space));
  for (const name of rest) applyMove(mine[name], moved[name], width, height);
  return Object.assign(places, mine);
}

/** Wide and low screens get the controls on top of the game, at the sides. */
export const isPortraitLayout = (width, height) => width / height <= 0.75 && height > 570;
