import { unzipSync, zipSync } from "fflate";
import { library } from "../library/library";
import { readCart } from "../cart/inspect";
import { isCartFile } from "../library/names";
import { CARTDATA, CARTS, SAVES, storage } from "./storage";

const MARKER = "pocket8-backup.json";
const isState = (name) => /^[^/]+\.state$/.test(name);
const isCartdata = (name) => /^[\w-]+\.p8d\.txt$/.test(name);
const isSafe = (path) => !path.split("/").some((part) => !part || part.startsWith("."));

/** Everything that belongs to the user, in one zip file. */
export const backup = {
  async create() {
    const files = {};
    const saved = [];
    const add = async (path, mtime) => {
      files[path] = [await storage.readBytes(path), { level: 0, mtime: mtime || Date.now() }];
      saved.push([path, mtime]);
    };
    for (const { id, mtime } of library.files.values()) await add(`${CARTS}/${id}`, mtime);
    for (const folder of [SAVES, CARTDATA]) {
      for (const file of await storage.list(folder)) {
        if (!file.isFolder && (isState(file.name) || isCartdata(file.name))) {
          await add(`${folder}/${file.name}`, file.mtime);
        }
      }
    }
    const encode = (data) => new TextEncoder().encode(JSON.stringify(data));
    files["library.json"] = encode(library.metadata);
    // zip times have no time zone and only every second one
    files[MARKER] = encode({ version: 1, files: Object.fromEntries(saved) });
    return zipSync(files);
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
    const files = unzipSync(bytes);
    const decode = (name) => JSON.parse(new TextDecoder().decode(files[name]));
    const { files: times } = decode(MARKER);
    const counts = { carts: 0, saves: 0 };

    const cartIds = [];
    for (const [path, data] of Object.entries(files)) {
      if (!path.startsWith(`${CARTS}/`) || !isSafe(path)) continue;
      const id = path.slice(CARTS.length + 1);
      if (!isCartFile(id.split("/").pop()) || (await storage.exists(path))) continue;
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
      const here = new Map((await storage.list(folder)).map((f) => [f.name, f.mtime]));
      const wanted = folder === SAVES ? isState : isCartdata;
      for (const [path, data] of Object.entries(files)) {
        const name = path.slice(folder.length + 1);
        if (!path.startsWith(`${folder}/`) || !wanted(name)) continue;
        if (here.has(name) && here.get(name) >= (times[path] || 0)) continue;
        await storage.writeBytes(path, data);
        counts.saves++;
      }
    }

    await library.mergeMetadata(files["library.json"] ? decode("library.json") : {});
    await library.scan();
    return counts;
  },
};
