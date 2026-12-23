import { writeCode } from "../cart/code";
import { encodeP8scii } from "../cart/p8scii";
import { drawCart } from "../cart/picture";
import { ROM_SIZE, writeCartPng } from "../cart/rom";
import source from "../assets/testcart.lua?raw";
import { useImport } from "./useImport";
import { useGameActions } from "./useGameActions";

/** 128x128 colours: "P8" in rainbow blocks. */
function drawLabel() {
  const rows = ["1110111", "1010101", "1110111", "1000101", "1000111"];
  const label = new Uint8Array(128 * 128).fill(1);
  rows.forEach((row, y) =>
    [...row].forEach((on, x) => {
      if (on === "0") return;
      for (let py = 0; py < 14; py++) {
        for (let px = 0; px < 14; px++) label[(28 + y * 15 + py) * 128 + 12 + x * 15 + px] = 8 + x;
      }
    }),
  );
  return label;
}

export function makeTestCart() {
  const rom = new Uint8Array(ROM_SIZE);
  writeCode(rom, encodeP8scii(source));
  return writeCartPng(rom, drawCart(drawLabel()));
}

/** Adds the built-in cart that shows whether everything works, and starts it. */
export function useTestCart() {
  const { importFiles } = useImport();
  const { play } = useGameActions();
  return async () => {
    const [id] = await importFiles([{ name: "pocket8_test.p8.png", bytes: makeTestCart() }]);
    if (id) await play(id, { state: "" });
  };
}
