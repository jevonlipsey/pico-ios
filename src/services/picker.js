import { Filesystem } from "@capacitor/filesystem";
import { Clipboard } from "@capacitor/clipboard";
import { FilePicker } from "@capawesome/capacitor-file-picker";
import { fromBase64 } from "../utils/bytes";
import { storage } from "./storage";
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
    const read = [];
    for (const { name, path } of files) {
      read.push({ name, bytes: await storage.readUri(path) });
      // iOS made a copy for us that nobody else removes
      if (isIos) await Filesystem.deleteFile({ path }).catch(() => {});
    }
    return read;
  } catch (e) {
    if (wasCancelled(e)) return [];
    throw e;
  }
}

export const picker = {
  /** @returns {Promise<{name: string, bytes: Uint8Array}[]>} */
  files: () =>
    isNative ? pickNative(() => FilePicker.pickFiles()) : pickInBrowser(),

  photos: () =>
    isNative
      ? // without transcoding, because the cart is hidden in the exact pixels
        pickNative(() => FilePicker.pickImages({ skipTranscoding: true }))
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
    return [{ name: decodeURIComponent(uri.split("/").pop()), bytes: await storage.readUri(uri) }];
  },
};
