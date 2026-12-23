import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Capacitor } from "@capacitor/core";
import { toBase64, fromBase64 } from "../utils/bytes";

// Everything the user owns is in the app's Documents folder, visible in the
// Files app. Android shares that folder with other apps, so it gets a subfolder.
export const CARTS = "Carts";
export const SAVES = "Saves";
export const CARTDATA = "Saves/cartdata";

const directory = Directory.Documents;
const ROOT = Capacitor.getPlatform() === "android" ? "Pocket8/" : "";
const at = (path) => ({ path: ROOT + path, directory });

async function write(options) {
  try {
    await Filesystem.writeFile({ ...options, recursive: true });
  } catch {
    // two first writes to a new folder both try to create it, one of them fails
    await Filesystem.writeFile({ ...options, recursive: true });
  }
}

async function entriesOf(path) {
  const { files } = await Filesystem.readdir(at(path));
  return files.map((f) => ({
    name: f.name,
    isFolder: f.type === "directory",
    size: f.size || 0,
    mtime: Number(f.mtime) || 0,
    uri: f.uri,
  }));
}

export const storage = {
  async readBytes(path) {
    const { data } = await Filesystem.readFile(at(path));
    return typeof data === "string"
      ? fromBase64(data)
      : new Uint8Array(await data.arrayBuffer());
  },

  async writeBytes(path, bytes) {
    await write({ ...at(path), data: toBase64(bytes) });
  },

  async readText(path) {
    const { data } = await Filesystem.readFile({ ...at(path), encoding: Encoding.UTF8 });
    return data;
  },

  async writeText(path, data) {
    await write({ ...at(path), data, encoding: Encoding.UTF8 });
  },

  /** Entries of a folder, or an empty list if it cannot be read. */
  list: (path) => entriesOf(path).catch(() => []),

  /** Only gives an empty list if the folder is empty or does not exist. */
  listStrict: async (path) => ((await storage.exists(path)) ? entriesOf(path) : []),

  async exists(path) {
    try {
      await Filesystem.stat(at(path));
      return true;
    } catch {
      return false;
    }
  },

  async ensureFolder(path) {
    if (await this.exists(path)) return;
    try {
      await Filesystem.mkdir({ ...at(path), recursive: true });
    } catch (e) {
      if (!(await this.exists(path))) throw e;
    }
  },

  async remove(path) {
    await Filesystem.deleteFile(at(path));
  },

  async removeFolder(path) {
    if (await this.exists(path)) {
      await Filesystem.rmdir({ ...at(path), recursive: true });
    }
  },

  async rename(from, to) {
    await Filesystem.rename({
      from: ROOT + from,
      to: ROOT + to,
      directory,
      toDirectory: directory,
    });
  },

  async uri(path) {
    return (await Filesystem.getUri(at(path))).uri;
  },

  /** Writes a file for the share sheet, outside the user's folder. */
  async writeTemporary(name, bytes) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      directory: Directory.Cache,
      data: toBase64(bytes),
    });
    return uri;
  },
};
