import { Clipboard } from "@capacitor/clipboard";
import { Share } from "@capacitor/share";
import { isNative, wasCancelled } from "./native";
import { storage } from "./storage";
import { fromBase64 } from "../utils/bytes";

function download(name, url) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

async function show(options) {
  try {
    await Share.share(options);
    return true;
  } catch (e) {
    if (wasCancelled(e)) return false;
    throw e;
  }
}

/** Opens the share sheet. In the browser, downloads instead. */
export const share = {
  bytes: (name, bytes) => share.stream(name, (write) => write(bytes)),

  /**
   * For big files: `produce` gets a function that writes the next piece.
   * @param {string} name
   * @param {(write: (bytes: Uint8Array) => Promise<void>) => Promise<void>} produce
   */
  async stream(name, produce) {
    if (isNative) {
      const file = await storage.temporaryFile(name);
      await produce((bytes) => file.append(bytes));
      return show({ files: [await file.uri()] });
    }
    const pieces = [];
    await produce(async (bytes) => void pieces.push(bytes));
    const url = URL.createObjectURL(new Blob(pieces));
    download(name, url);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  },

  dataUrl: (name, url) => share.bytes(name, fromBase64(url)),

  text: (text) => Clipboard.write({ string: text }),
};
