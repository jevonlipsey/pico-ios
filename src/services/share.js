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
  async bytes(name, bytes) {
    if (isNative) return show({ files: [await storage.writeTemporary(name, bytes)] });
    const url = URL.createObjectURL(new Blob([bytes]));
    download(name, url);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  },

  dataUrl: (name, url) => share.bytes(name, fromBase64(url)),

  text: (text) => Clipboard.write({ string: text }),
};
