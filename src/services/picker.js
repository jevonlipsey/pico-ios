import { Filesystem } from "@capacitor/filesystem";
import { Clipboard } from "@capacitor/clipboard";
import { FilePicker } from "@capawesome/capacitor-file-picker";
import { fromBase64 } from "../utils/bytes";
import { isIos, isNative, Pocket8, wasCancelled } from "./native";

/** Browser File objects, from an input, a drop or a paste. */
export const readFiles = (files) =>
  Promise.all(
    [...files].map(async (file) => ({
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })),
  );

function pickInBrowser(accept) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (accept) input.accept = accept;
    input.onchange = () => resolve(readFiles(input.files));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

async function pickNative(pick) {
  try {
    const { files } = await pick();
    return files.map((f) => ({ name: f.name, bytes: fromBase64(f.data) }));
  } catch (e) {
    if (wasCancelled(e)) return [];
    throw e;
  }
}

export const picker = {
  /** @returns {Promise<{name: string, bytes: Uint8Array}[]>} */
  files: () =>
    isNative ? pickNative(() => FilePicker.pickFiles({ readData: true })) : pickInBrowser(),

  photos: () =>
    isNative
      ? // without transcoding, because the cart is hidden in the exact pixels
        pickNative(() => FilePicker.pickImages({ readData: true, skipTranscoding: true }))
      : pickInBrowser("image/png"),

  /** What was copied: { files } for a cart picture, or { text }. */
  async clipboard() {
    if (isIos) {
      const { data } = await Pocket8.clipboardImage().catch(() => ({}));
      if (data) return { files: [{ name: "pasted.png", bytes: fromBase64(data) }] };
    }
    if (isNative) {
      const { type, value } = await Clipboard.read().catch(() => ({}));
      if (!value) return {};
      if (type?.startsWith("image/")) return { files: [{ name: "pasted.png", bytes: fromBase64(value) }] };
      return { text: value };
    }
    for (const item of await navigator.clipboard.read()) {
      if (item.types.includes("image/png")) {
        const blob = await item.getType("image/png");
        return { files: await readFiles([new File([blob], "pasted.png")]) };
      }
      if (item.types.includes("text/plain")) {
        return { text: await (await item.getType("text/plain")).text() };
      }
    }
    return {};
  },

  /** A file that another app sent to Pocket8. */
  async opened(uri) {
    const { data } = await Filesystem.readFile({ path: uri });
    return [{ name: decodeURIComponent(uri.split("/").pop()), bytes: fromBase64(data) }];
  },
};
