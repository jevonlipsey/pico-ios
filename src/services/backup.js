import { unzipSync, Zip, ZipPassThrough } from "fflate";
import { library } from "../library/library";
import { readCart } from "../cart/inspect";
import { isCartFile } from "../library/names";
import { CARTDATA, CARTS, SAVES, storage } from "./storage";

const MARKER = "pocket8-backup.json";
const PIECE = 2 * 1024 * 1024;
// zip files cannot have older dates
const OLDEST = Date.UTC(1980, 0, 2);
const isState = (name) => /^[^/]+\.state$/.test(name);
const isCartdata = (name) => /^[\w-]+\.p8d\.txt$/.test(name);
const isSafe = (path) => !path.split("/").some((part) => !part || part.startsWith("."));

/** Collects what a zip gives out, and passes it on in larger pieces. */
function createZip(write) {
  let pieces = [];
  let size = 0;
  let error = null;
  const zip = new Zip((e, data) => {
    error ||= e;
    if (!data) return;
    pieces.push(data);
    size += data.length;
  });
  const flush = async () => {
    if (error) throw error;
    const all = new Uint8Array(size);
    let at = 0;
    for (const piece of pieces) {
      all.set(piece, at);
      at += piece.length;
    }
    pieces = [];
    size = 0;
    if (all.length) await write(all);
  };
  return {
    async add(path, bytes, mtime) {
      const file = new ZipPassThrough(path);
      file.mtime = mtime > OLDEST ? mtime : Date.now();
      zip.add(file);
      if (error) throw error;
      file.push(bytes, true);
      if (size > PIECE) await flush();
    },
    async end() {
      zip.end();
      await flush();
    },
  };
}

/** Everything that belongs to the user, in one zip file. */
export const backup = {
  /** @param {(bytes: Uint8Array) => Promise<void>} write gets the file in pieces */
  async create(write) {
    const zip = createZip(write);
    const saved = [];
    const add = async (path, mtime) => {
      await zip.add(path, await storage.readBytes(path), mtime);
      saved.push([path, mtime]);
    };
    for (const { id, mtime } of library.files.values()) await add(`${CARTS}/${id}`, mtime);
    for (const folder of [SAVES, CARTDATA]) {
      for (const file of await storage.listStrict(folder)) {
        if (!file.isFolder && (isState(file.name) || isCartdata(file.name))) {
          await add(`${folder}/${file.name}`, file.mtime);
        }
      }
    }
    const encode = (data) => new TextEncoder().encode(JSON.stringify(data));
    await zip.add("library.json", encode(library.metadata));
    // zip times have no time zone and only every second one
    await zip.add(MARKER, encode({ version: 1, files: Object.fromEntries(saved) }));
    await zip.end();
  },

  isBackup(bytes) {
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
    try {
      return MARKER in unzipSync(bytes, { filter: ({ name }) => name === MARKER });
    } catch {
      return false;
    }
  },

  /** Adds what is missing here. Never replaces something newer. */
  async restore(bytes) {
    // one file at a time, together they may not fit into memory
    const paths = [];
    unzipSync(bytes, { filter: ({ name }) => (paths.push(name), false) });
    const read = (path) => unzipSync(bytes, { filter: ({ name }) => name === path })[path];
    const decode = (path) => JSON.parse(new TextDecoder().decode(read(path)));
    const { files: times } = decode(MARKER);
    const counts = { carts: 0, saves: 0 };

    const cartIds = [];
    for (const path of paths) {
      if (!path.startsWith(`${CARTS}/`) || !isSafe(path)) continue;
      const id = path.slice(CARTS.length + 1);
      if (!isCartFile(id.split("/").pop()) || (await storage.exists(path))) continue;
      const data = read(path);
      try {
        readCart(data);
      } catch {
        continue;
      }
      await storage.writeBytes(path, data);
      cartIds.push(id);
      counts.carts++;
    }

    for (const folder of [SAVES, CARTDATA]) {
      const here = new Map((await storage.listStrict(folder)).map((f) => [f.name, f.mtime]));
      const wanted = folder === SAVES ? isState : isCartdata;
      for (const path of paths) {
        const name = path.slice(folder.length + 1);
        if (!path.startsWith(`${folder}/`) || !wanted(name)) continue;
        if (here.has(name) && here.get(name) >= (times[path] || 0)) continue;
        await storage.writeBytes(path, read(path));
        counts.saves++;
      }
    }

    await library.mergeMetadata(paths.includes("library.json") ? decode("library.json") : {});
    await library.scan();
    return counts;
  },
};
