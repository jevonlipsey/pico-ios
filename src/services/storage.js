import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Capacitor } from "@capacitor/core";
import { toBase64, fromBase64 } from "../utils/bytes";

// Everything the user owns is in the app's Documents folder, visible in the
// Files app. Android shares that folder with other apps, so it gets a subfolder.
export const CARTS = "Carts";
export const SAVES = "Saves";
export const CARTDATA = "Saves/cartdata";

// for the share sheet, emptied before the next file goes there
const SHARED = "shared";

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

  /** Size and time of a file, or null. */
  async stat(path) {
    try {
      const { size, mtime } = await Filesystem.stat(at(path));
      return { size: size || 0, mtime: Number(mtime) || 0 };
    } catch {
      return null;
    }
  },

  exists: async (path) => (await storage.stat(path)) !== null,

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

  /**
   * A file for the share sheet, outside the user's folder. It is written piece
   * by piece, so a big one never has to be in memory as a whole.
   */
  async temporaryFile(name) {
    const file = { path: `${SHARED}/${name}`, directory: Directory.Cache };
    await Filesystem.rmdir({ path: SHARED, directory: Directory.Cache, recursive: true }).catch(() => {});
    await Filesystem.writeFile({ ...file, data: "", recursive: true });
    return {
      append: (bytes) => Filesystem.appendFile({ ...file, data: toBase64(bytes) }),
      uri: async () => (await Filesystem.getUri(file)).uri,
    };
  },

  /** Reads a file that is not in the user's folder, by its URL. */
  async readUri(uri) {
    try {
      // much lighter than base64, which matters for big zips
      const response = await fetch(Capacitor.convertFileSrc(uri));
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
    } catch {
      // the slow way always works
    }
    return fromBase64((await Filesystem.readFile({ path: uri })).data);
  },
};
