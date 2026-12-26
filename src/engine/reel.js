export const SIZE = 128;
const PIXELS = SIZE * SIZE;

/*
 * The last pictures of a game, to play backwards. PICO-8 shows 16 colors at a
 * time, so two pixels fit in a byte and a picture takes 8 KB. Some games change
 * the colors on the way down the screen, their pictures take twice as much.
 *
 * Packing is only a loop, because it runs 30 times per second all the time:
 * pictures as they are sent to other devices are smaller, but take far longer.
 */
export class Reel {
  constructor() {
    this.pictures = []; // { time, bytes, colors }, the oldest first
    this.colors = []; // all that were seen, in this order
    this.lookup = new Uint8Array(1024); // place of a color in `colors`, plus one
    this.indexes = new Uint8Array(PIXELS);
    this.spare = [];
  }

  get length() {
    return this.pictures.length;
  }

  indexOf(color) {
    const slot = (color ^ (color >>> 9) ^ (color >>> 17)) & 1023;
    const known = this.lookup[slot] - 1;
    if (known >= 0 && this.colors[known] === color) return known;
    let index = this.colors.indexOf(color);
    if (index < 0) {
      if (this.colors.length === 254) return 0; // no PICO-8 picture any more
      index = this.colors.push(color) - 1;
    }
    this.lookup[slot] = index + 1;
    return index;
  }

  /** @param {Uint32Array} pixels 128 by 128 */
  add(time, pixels) {
    const { indexes } = this;
    const local = new Map(); // of the colors in this picture
    let last = -1;
    let place = 0;
    for (let i = 0; i < PIXELS; i++) {
      const color = pixels[i];
      // most pixels are like the one before
      if (color !== last) {
        last = color;
        const index = this.indexOf(color);
        place = local.get(index);
        if (place === undefined) local.set(index, (place = local.size));
      }
      indexes[i] = place;
    }
    const isSmall = local.size <= 16;
    const bytes = this.memory(isSmall ? PIXELS / 2 : PIXELS);
    if (isSmall) for (let i = 0, j = 0; i < PIXELS; i += 2, j++) bytes[j] = indexes[i] | (indexes[i + 1] << 4);
    else bytes.set(indexes);
    this.pictures.push({ time, bytes, colors: Uint8Array.from(local.keys()) });
  }

  memory(length) {
    const at = this.spare.findIndex((bytes) => bytes.length === length);
    return at < 0 ? new Uint8Array(length) : this.spare.splice(at, 1)[0];
  }

  release(pictures) {
    // a few, the rest goes when going back
    for (const { bytes } of pictures) if (this.spare.length < 4) this.spare.push(bytes);
  }

  /** The place of the picture that was on screen at this time. */
  find(time) {
    let [low, high] = [0, this.pictures.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.pictures[middle].time <= time) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  /** @param {Uint32Array} pixels gets the picture at this place */
  read(place, pixels) {
    const { bytes, colors } = this.pictures[place];
    const palette = Uint32Array.from(colors, (index) => this.colors[index]);
    if (bytes.length === PIXELS) for (let i = 0; i < PIXELS; i++) pixels[i] = palette[bytes[i]];
    else {
      for (let i = 0, j = 0; i < PIXELS; i += 2, j++) {
        pixels[i] = palette[bytes[j] & 15];
        pixels[i + 1] = palette[bytes[j] >> 4];
      }
    }
  }

  dropBefore(time) {
    let count = 0;
    while (count < this.pictures.length && this.pictures[count].time < time) count++;
    if (count) this.release(this.pictures.splice(0, count));
  }

  dropAfter(time) {
    const count = this.pictures.findIndex((picture) => picture.time > time);
    if (count >= 0) this.release(this.pictures.splice(count));
  }

  get bytes() {
    return this.pictures.reduce((sum, { bytes }) => sum + bytes.length, 0);
  }
}
