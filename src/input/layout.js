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

/*
 * With "Trackpad" as the mouse control of a game, a pad takes the place of the
 * directions and two click buttons that of O and X, of the first player on the
 * screen. A small switch goes back to those and here again. Select, Start,
 * rewind and fast forward are where they always are.
 */
const SWITCH = { width: 56, height: 36 };
/** The pad, compared to the D-pad it replaces. */
const PAD_LARGEST = { width: 1.2, height: 1.1 };
/** Narrower than this is no room to put a pad. */
const PAD_SMALLEST = 72;

const rectOf = ({ x, y, width, height }) => ({ left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 });

/**
 * The largest free rectangle within `region`, up to `largest`, as close to
 * `near` as that goes. Null if nothing is `smallest`.
 */
function findRoom(region, taken, gap, largest, smallest, near) {
  const others = taken.map(rectOf);
  const lefts = [region.left, ...others.map((o) => o.right + gap)].filter((x) => x >= region.left);
  const rights = [region.right, ...others.map((o) => o.left - gap)].filter((x) => x <= region.right);
  let best = null;
  for (const left of lefts) {
    for (const right of rights) {
      if (right - left < smallest.width) continue;
      const width = Math.min(largest.width, right - left);
      const inColumn = others.filter((o) => o.left - gap < right - 0.01 && o.right + gap > left + 0.01);
      const ends = [...inColumn.map((o) => [o.top - gap, o.bottom + gap]).sort((a, b) => a[0] - b[0]), [region.bottom, region.bottom]];
      let top = region.top;
      for (const [from, to] of ends) {
        const bottom = Math.min(from, region.bottom);
        if (bottom - top >= smallest.height) {
          const height = Math.min(largest.height, bottom - top);
          const x = clamp(near.x, left + width / 2, right - width / 2);
          const y = clamp(near.y, top + height / 2, bottom - height / 2);
          const score = width * height - 30 * Math.hypot(x - near.x, y - near.y);
          if (!best || score > best.score) best = { x, y, width, height, score };
        }
        top = Math.max(top, to);
      }
    }
  }
  if (!best) return null;
  const { x, y, width, height } = best;
  return { x, y, width, height };
}

/** Where the click buttons go: where O and X are, but never on the picture. */
function placeClicks(width, isPortrait, { dpad, upper, lower }, picture) {
  const usual = { clickleft: { ...lower }, clickright: { ...upper } };
  if (isPortrait || !picture) return usual;
  const start = picture.x + picture.width / 2 + EDGE;
  const side = width - EDGE - start;
  if (lower.x - lower.width / 2 >= start) return usual;
  // further out, if that is enough
  const shift = width - EDGE - (upper.x + upper.width / 2);
  if (lower.x + shift - lower.width / 2 >= start) {
    return { clickleft: { ...lower, x: lower.x + shift }, clickright: { ...upper, x: upper.x + shift } };
  }
  // one above the other
  const size = Math.min(lower.width, side);
  // no room beside the picture: over it, like everything else
  if (size < 40) return usual;
  const place = { x: start + side / 2, width: size, height: size };
  const apart = (size + APART) / 2;
  return { clickleft: { ...place, y: dpad.y + apart }, clickright: { ...place, y: dpad.y - apart } };
}

function placePad(width, height, isPortrait, dpad, clicks, taken, { picture, top = 0 }) {
  const right = isPortrait
    ? Math.min(width / 2 + 40, clicks.clickleft.x - clicks.clickleft.width / 2 - APART)
    : picture
      ? picture.x - picture.width / 2 - EDGE
      : width * 0.4;
  const inset = isPortrait ? INSET.portrait : INSET.landscape;
  const largest = { width: dpad.width * PAD_LARGEST.width, height: dpad.width * PAD_LARGEST.height };
  const smallest = { width: PAD_SMALLEST, height: PAD_SMALLEST };
  const room = (left, gap) => findRoom({ left, right, top: top + EDGE, bottom: height - EDGE }, taken, gap, largest, smallest, dpad);
  // like the D-pad where there is no room, which is over the picture then
  return room(inset, APART) || room(EDGE, 3) || { ...dpad };
}

function placeSwitch(width, height, isPortrait, taken, { picture, top = 0 }) {
  const region = { left: EDGE, right: width - EDGE, top: top + EDGE, bottom: height - EDGE };
  // out of the way of both thumbs: up in the middle, or above the click buttons
  const near = {
    x: isPortrait ? width / 2 : width - (picture ? (width - picture.width) / 4 : 80),
    y: top + BELOW + SWITCH.height / 2 + (isPortrait ? 0 : 50),
  };
  const room = (others, gap) => findRoom(region, others, gap, SWITCH, SWITCH, near);
  const all = picture && !isPortrait ? [...taken, picture] : taken;
  return room(all, APART) || room(all, 3) || room(taken, 3) || { ...near, ...SWITCH };
}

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
 * @param {""|"on"|"off"} [trackpad] if the game has one, and if it is shown
 * @returns {Record<string, {x, y, width, height, scale}>} in pixels, always
 *   completely inside the area
 */
export function placeControls(width, height, isPortrait, moved = {}, players = [0], shoulders = [], space = {}, trackpad = "") {
  if (trackpad) return withTrackpad(width, height, isPortrait, moved, players, shoulders, space, trackpad === "on");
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

function withTrackpad(width, height, isPortrait, moved, players, shoulders, space, isOn) {
  // what stays is where it is without a trackpad
  const places = placeControls(width, height, isPortrait, moved, players, shoulders, space);
  const usual = defaultsForAll(width, height, isPortrait, players);
  const clicks = placeClicks(width, isPortrait, usual, space.picture);
  const { dpad, upper, lower, ...others } = places;
  const stay = Object.values(others);
  // at one place, whether the pad is shown or the buttons
  const change = placeSwitch(width, height, isPortrait, [...stay, dpad, upper, lower, ...Object.values(clicks)], space);
  if (!isOn) {
    applyMove(change, moved.switch, width, height);
    return Object.assign(places, { switch: change });
  }
  // the room for the pad is what the others leave before they are moved, so it keeps its size
  const taken = [...stay, change, ...Object.values(clicks)];
  const pad = placePad(width, height, isPortrait, usual.dpad, clicks, taken, space);
  applyMove(change, moved.switch, width, height);
  for (const [name, place] of Object.entries(clicks)) applyMove(place, moved[name], width, height);
  applyMove(pad, moved.pad, width, height);
  return { ...others, pad, ...clicks, switch: change };
}

/** Wide and low screens get the controls on top of the game, at the sides. */
export const isPortraitLayout = (width, height) => width / height <= 0.75 && height > 570;

/*
 * What the player arranged is kept for each kind of screen: upright and
 * sideways, small and large. A phone that folds has all four. The names of the
 * small ones are those of older versions, which had no others.
 */
const LARGE = 500;
const TALL_AND_LOW = "landscape-tall";

/** @returns {string} which of the player's arrangements a screen uses */
export function layoutName(width, height) {
  const name = isPortraitLayout(width, height) ? "portrait" : height > width ? TALL_AND_LOW : "landscape";
  return Math.min(width, height) >= LARGE ? `${name}-large` : name;
}

/** The arrangement for a screen. Until it has its own, that of the closest one. */
export function layoutFor(all, name) {
  const [usual] = name.split("-");
  return all?.[name] ?? all?.[usual] ?? {};
}

/** The smallest that the picture can be made, of the size it has by itself. */
export const SMALLEST_PICTURE = 0.4;

/**
 * Where the picture of the game is.
 * @param {{ width: number, height: number }} screen
 * @param {{ x: number, y: number, side: number }} home the square it is in by
 *   itself, by its middle
 * @param {{ x?: number, y?: number, width?: number, height?: number }} [own]
 *   what the player chose: how far from there, in parts of the screen, and how
 *   large, in parts of the square
 * @returns {{ x, y, width, height }} in pixels, by its middle, always
 *   completely on the screen
 */
export function placePicture(screen, home, own = {}) {
  const part = (value) => (Number.isFinite(value) ? value : 1);
  const offset = (value) => (Number.isFinite(value) ? value : 0);
  const smallest = home.side * SMALLEST_PICTURE;
  // in whole pixels, like the square
  const width = Math.round(clamp(part(own.width) * home.side, smallest, Math.max(home.side, screen.width)));
  const height = Math.round(clamp(part(own.height) * home.side, smallest, Math.max(home.side, screen.height)));
  const inside = (middle, size, room) => (size >= room ? room / 2 : clamp(middle, size / 2, room - size / 2));
  return {
    x: inside(home.x + offset(own.x) * screen.width, width, screen.width),
    y: inside(home.y + offset(own.y) * screen.height, height, screen.height),
    width,
    height,
  };
}
