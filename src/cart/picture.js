const PALETTE = [
  "000000", "1d2b53", "7e2553", "008751", "ab5236", "5f574f", "c2c3c7", "fff1e8",
  "ff004d", "ffa300", "ffec27", "00e436", "29adff", "83769c", "ff77a8", "ffccaa",
  "291814", "111d35", "422136", "125359", "742f29", "49333b", "a28879", "f3ef7d",
  "be1250", "ff6c24", "a8e72e", "00b543", "065ab5", "754665", "ff6e59", "ff9d81",
].map((c) => [0, 2, 4].map((i) => parseInt(c.substr(i, 2), 16)));

const LABEL = 128;

/** The nearest PICO-8 colour of every pixel of a 128x128 RGBA picture. */
export function toLabel(rgba) {
  const label = new Uint8Array(LABEL * LABEL);
  for (let i = 0; i < label.length; i++) {
    let best = Infinity;
    PALETTE.forEach(([r, g, b], color) => {
      const distance = (rgba[i * 4] - r) ** 2 + (rgba[i * 4 + 1] - g) ** 2 + (rgba[i * 4 + 2] - b) ** 2;
      if (distance < best) {
        best = distance;
        label[i] = color;
      }
    });
  }
  return label;
}

/** A label from any picture the browser can show, cropped to its middle. */
export async function labelFromImage(bytes) {
  const image = await createImageBitmap(new Blob([bytes]));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = LABEL;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const side = Math.min(image.width, image.height);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, LABEL, LABEL);
  image.close();
  return toLabel(context.getImageData(0, 0, LABEL, LABEL).data);
}

const WIDTH = 160;
const HEIGHT = 205;

/** A plain cartridge for carts that come without a picture. */
export function drawCart(label) {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
  const rect = (x0, y0, w, h, color) => {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) rgba.set([...PALETTE[color], 255], (y * WIDTH + x) * 4);
  };
  rect(4, 4, 152, 197, 5);
  rect(6, 6, 148, 193, 13);
  rect(14, 22, 132, 132, 5);
  rect(16, 24, 128, 128, 0);
  rect(16, 166, 128, 22, 5);
  // the notch
  for (let i = 0; i < 14; i++) {
    for (let x = 143 + i; x < WIDTH; x++) rgba.fill(0, ((200 - i) * WIDTH + x) * 4, ((200 - i) * WIDTH + x) * 4 + 4);
  }
  if (label) {
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) rect(16 + x, 24 + y, 1, 1, label[y * 128 + x] & 31);
  }
  return { width: WIDTH, height: HEIGHT, rgba };
}
