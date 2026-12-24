import { Capacitor } from "@capacitor/core";
import { storage, CARTS } from "../services/storage";
import { bbs, isBbsId } from "../services/bbs";
import { inspectCart, readCart } from "../cart/inspect";
import { sameBytes } from "../utils/bytes";
import { prepareImport } from "./importer";
import { allParts, groupCarts } from "./parts";
import { capitalized, folderOf, isCartFile, legacyName, nameFromFile, stemOf, withoutRevision } from "./names";

const METADATA_FILE = "library.json";
const INDEX_FILE = "library_index.json";
const INDEX_VERSION = 2;
const SKIPPED_FOLDERS = new Set(["__MACOSX", "Cache", "Images", "Saves"]);

const cartPath = (id) => `${CARTS}/${id}`;

/*
 * The carts on the device.
 *
 * A cart's id is its path below Carts/, so a cart directly in Carts/ has its
 * file name as id. Two files are kept next to the folder:
 *
 * - library.json: what the user did, per id: name, favourite, play counts,
 *   and for multicart games the ids of the parts (subCarts). Must not be lost.
 * - library_index.json: the last scan plus what inspectCart found in each
 *   file, so starting up does not read every cart. Safe to delete.
 */
export class Library {
  constructor() {
    this.metadata = {};
    this.files = new Map();
    this.listeners = new Set();
    this.ready = null;
    this.working = Promise.resolve();
    this.coverRoot = null;
    this.webCovers = new Map();
  }

  /** Loads what is known from last time. Quick, does not scan. */
  init() {
    this.ready ??= this.load().catch((e) => {
      this.ready = null;
      throw e;
    });
    return this.ready;
  }

  async load() {
    await storage.ensureFolder(CARTS);
    this.metadata = await this.readMetadata();

    try {
      const index = JSON.parse(await storage.readText(INDEX_FILE));
      if (index.version === INDEX_VERSION) {
        this.files = new Map(index.files.map((f) => [f.id, f]));
      }
    } catch {
      // no index yet
    }
    if (Capacitor.isNativePlatform()) this.coverRoot = await storage.uri(CARTS);
    // caches of older versions, with paths that break when the app updates
    localStorage.removeItem("pico_cached_games");
    localStorage.removeItem("pico_handoff_payload");
    localStorage.removeItem("pico_handoff_name");

    if (this.files.size === 0) await this.scan();
  }

  async readMetadata() {
    for (const file of [METADATA_FILE, `${METADATA_FILE}.bak`]) {
      if (!(await storage.exists(file))) continue;
      try {
        const data = JSON.parse(await storage.readText(file));
        if (data && typeof data === "object" && !Array.isArray(data)) {
          return this.repairMetadata(data);
        }
      } catch (e) {
        console.error(`[library] ${file} is damaged`, e);
      }
    }
    return {};
  }

  /** Older versions counted plays under the display name. */
  repairMetadata(data) {
    for (const [key, stray] of Object.entries(data)) {
      if (isCartFile(key)) continue;
      const owner = Object.keys(data).find(
        (id) => isCartFile(id) && (data[id].displayName || legacyName(id)) === key,
      );
      if (owner) {
        data[owner].playCount = (data[owner].playCount || 0) + (stray.playCount || 0);
        data[owner].lastPlayed = Math.max(data[owner].lastPlayed || 0, stray.lastPlayed || 0);
        data[owner].isFavorite ||= stray.isFavorite;
      }
      delete data[key];
    }
    for (const [id, meta] of Object.entries(data)) {
      if (meta.displayName === legacyName(id) || meta.displayName === "") delete meta.displayName;
    }
    return data;
  }

  // ---------------------------------------------------------------- reading

  /** The games to show. Parts of multicart games are left out. */
  games() {
    const hidden = new Set();
    for (const [id, meta] of Object.entries(this.metadata)) {
      if (this.files.has(id)) meta.subCarts?.forEach((part) => hidden.add(part));
    }
    return [...this.files.values()].filter((f) => !hidden.has(f.id)).map((f) => this.game(f));
  }

  game(file) {
    const meta = this.metadata[file.id] || {};
    const { title, author, devkit } = file.info || {};
    // old BBS carts are named with a number, their title says more
    const isNumber = /^\d+$/.test(stemOf(file.id));
    return {
      id: file.id,
      name: meta.displayName || meta.title || (isNumber && capitalized(title)) || nameFromFile(file.id),
      author: meta.author || author || "",
      folder: folderOf(file.id),
      cover: this.coverOf(file.id),
      mtime: file.mtime,
      lastPlayed: meta.lastPlayed || 0,
      playCount: meta.playCount || 0,
      isFavorite: !!meta.isFavorite,
      parts: (meta.subCarts || []).filter((id) => this.files.has(id)),
      bbsId: meta.bbsId || null,
      devkit: !!devkit,
    };
  }

  find(id) {
    const file = this.files.get(id);
    return file ? this.game(file) : null;
  }

  /** A cart from the BBS that is here. Without a revision, the newest one. */
  findBbs(bbsId) {
    const wanted = bbsId.toLowerCase();
    let best = null;
    let bestRevision = -1;
    for (const id of this.files.keys()) {
      const own = (this.metadata[id]?.bbsId || stemOf(id)).toLowerCase();
      if (own === wanted) return id;
      const revision = Number(/-(\d+)$/.exec(own)?.[1] ?? -1);
      if (withoutRevision(own) === wanted && revision > bestRevision) {
        best = id;
        bestRevision = revision;
      }
    }
    return best;
  }

  coverOf(id) {
    if (!/\.png$/i.test(id)) return null;
    if (!this.coverRoot) return this.webCovers.get(id) || null;
    const path = id.split("/").map(encodeURIComponent).join("/");
    const { mtime } = this.files.get(id) || {};
    return `${Capacitor.convertFileSrc(`${this.coverRoot.replace(/\/$/, "")}/${path}`)}?v=${mtime || 0}`;
  }

  /** The browser has no file URLs, so covers are loaded one by one. */
  async loadWebCover(id) {
    if (this.coverRoot || this.webCovers.has(id) || !/\.png$/i.test(id)) return;
    const bytes = await storage.readBytes(cartPath(id));
    this.webCovers.set(id, URL.createObjectURL(new Blob([bytes], { type: "image/png" })));
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  changed() {
    this.listeners.forEach((listener) => listener());
  }

  /** Runs changes one after another, so they cannot overwrite each other. */
  exclusive(work) {
    const result = this.working.then(work);
    this.working = result.catch(() => {});
    return result;
  }

  // --------------------------------------------------------------- scanning

  /** Looks for added, changed and deleted files. */
  scan() {
    return this.exclusive(async () => {
      const found = new Map();
      const visit = async (folder) => {
        let entries;
        try {
          entries = await storage.listStrict(folder ? cartPath(folder) : CARTS);
        } catch (e) {
          // not readable right now, which does not mean that it is empty
          console.warn("[library] could not list", folder || CARTS, e);
          for (const [id, file] of this.files) if (!folder || id.startsWith(`${folder}/`)) found.set(id, file);
          return;
        }
        for (const entry of entries) {
          if (entry.name.startsWith(".")) continue;
          const id = folder ? `${folder}/${entry.name}` : entry.name;
          if (entry.isFolder) {
            if (!SKIPPED_FOLDERS.has(entry.name)) await visit(id);
          } else if (isCartFile(entry.name)) {
            const known = this.files.get(id);
            const same = known && known.mtime === entry.mtime && known.size === entry.size;
            found.set(id, {
              id,
              mtime: entry.mtime,
              size: entry.size,
              info: same ? known.info : null,
            });
            if (known && !same) this.forgetCover(id);
          }
        }
      };
      await visit("");

      const isSame =
        found.size === this.files.size &&
        [...found].every(([id, { mtime, size }]) => {
          const known = this.files.get(id);
          return known?.mtime === mtime && known.size === size;
        });
      if (isSame) return found.size;
      this.files = found;
      await this.saveIndex();
      this.changed();
      return found.size;
    });
  }

  /**
   * Reads carts that were not looked at yet, for authors, search and
   * multicart games. Slow for big libraries, so it runs in the background.
   */
  async inspectNew(shouldStop = () => false) {
    const waiting = [...this.files.values()].filter((f) => !f.info);
    if (!waiting.length) return;
    let done = 0;
    let shown = Date.now();
    for (const file of waiting) {
      if (shouldStop()) break;
      if (this.files.get(file.id) !== file) continue;
      try {
        file.info = inspectCart(readCart(await storage.readBytes(cartPath(file.id))));
      } catch (e) {
        file.info = { problem: e.message };
      }
      done++;
      if (Date.now() - shown > 1000) {
        this.changed();
        shown = Date.now();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!done) return;
    await this.exclusive(async () => {
      if (this.dropWrongParts()) await this.saveMetadata();
      await this.saveIndex();
    });
    this.changed();
  }

  /** Older versions hid carts whose names were merely similar. */
  dropWrongParts() {
    let dropped = false;
    for (const [id, meta] of Object.entries(this.metadata)) {
      const info = this.files.get(id)?.info;
      if (meta.subCarts?.length && info && !info.problem && !info.usesLoad) {
        delete meta.subCarts;
        dropped = true;
      }
    }
    return dropped;
  }

  // --------------------------------------------------------------- changing

  /**
   * @param {{name: string, bytes: Uint8Array}[]} files
   * @returns {Promise<{added: string[], known: string[], errors: {name, message}[]}>}
   *   ids of the games (not their parts) that were added or already there
   */
  async import(files) {
    await this.init();
    const { carts, errors } = prepareImport(files);
    return this.exclusive(async () => {
      const added = new Set();
      const known = new Set();
      for (const cart of carts) {
        try {
          const status = await this.store(cart.id, cart.bytes, cart.info);
          (status === "same" ? known : added).add(cart.id);
        } catch (e) {
          console.error("[library] could not store", cart.id, e);
          errors.push({ name: cart.id, message: "This cart could not be saved." });
        }
      }

      const stored = carts.map((c) => c.id).filter((id) => added.has(id) || known.has(id));
      const mains = this.linkParts(stored);
      await this.saveMetadata();
      await this.saveIndex();
      this.changed();
      return {
        added: mains.filter((id) => added.has(id) || this.partsOf(id).some((p) => added.has(p))),
        known: mains.filter((id) => known.has(id) && !this.partsOf(id).some((p) => added.has(p))),
        errors,
      };
    });
  }

  partsOf(id) {
    return this.metadata[id]?.subCarts || [];
  }

  async store(id, bytes, info) {
    if (this.files.has(id)) {
      const old = await storage.readBytes(cartPath(id)).catch(() => null);
      if (old && sameBytes(old, bytes)) return "same";
    }
    await storage.writeBytes(cartPath(id), bytes);
    const entry = await storage.stat(cartPath(id));
    this.forgetCover(id);
    this.files.set(id, {
      id,
      mtime: entry?.mtime || Date.now(),
      size: entry?.size ?? bytes.length,
      info,
    });
    return "new";
  }

  /** Connects new carts with each other and with games they belong to. */
  linkParts(ids) {
    const all = [...this.files.values()].filter((f) => f.info && !f.info.problem);
    // carts already here that load one of the new ones, and the other way round
    const related = new Set(ids);
    for (const file of all) {
      const parts = allParts(file, all);
      if (ids.includes(file.id)) parts.forEach((id) => related.add(id));
      else if (parts.some((id) => ids.includes(id))) related.add(file.id);
    }

    const mains = [];
    for (const { main, parts } of groupCarts(all.filter((f) => related.has(f.id)))) {
      this.metadata[main] = { playCount: 0, lastPlayed: 0, ...this.metadata[main] };
      if (parts.length) this.metadata[main].subCarts = parts;
      else if (!this.files.get(main).info.usesLoad) delete this.metadata[main].subCarts;
      for (const part of parts) if (this.metadata[part]) delete this.metadata[part].subCarts;
      if (ids.includes(main) || parts.some((id) => ids.includes(id))) mains.push(main);
    }
    return mains;
  }

  /**
   * Gets a BBS cart, from the device if it is already here. Returns its id.
   * @param {{title: string, author: string}} [known] saves asking the BBS
   */
  async addFromBbs(bbsId, known) {
    await this.init();
    if (!isBbsId(bbsId)) throw new Error("That is not a valid cart id.");
    const wanted = bbsId.toLowerCase();
    const have = (id) => this.files.has(id) && this.checkCart(id);
    if (await have(`${wanted}.p8.png`)) return `${wanted}.p8.png`;

    const { id: exact, bytes } = await bbs.download(wanted);
    const id = `${exact}.p8.png`;
    if (await have(id)) return id;
    const info = known || (await bbs.info(exact).catch(() => null));

    return this.exclusive(async () => {
      await this.store(id, bytes, inspectCart(readCart(bytes)));
      this.metadata[id] = {
        playCount: 0,
        lastPlayed: 0,
        ...this.metadata[id],
        bbsId: exact,
        ...(info?.title && { title: info.title }),
        ...(info?.author && { author: info.author }),
      };
      await this.saveMetadata();
      await this.saveIndex();
      this.changed();
      return id;
    });
  }

  async checkCart(id) {
    try {
      readCart(await storage.readBytes(cartPath(id)));
      return true;
    } catch {
      return false;
    }
  }

  readBytes(id) {
    return storage.readBytes(cartPath(id));
  }

  edit(id, change) {
    return this.exclusive(async () => {
      this.metadata[id] = { playCount: 0, lastPlayed: 0, ...this.metadata[id] };
      change(this.metadata[id]);
      this.changed();
      await this.saveMetadata();
    });
  }

  markPlayed(id) {
    return this.edit(id, (meta) => {
      meta.lastPlayed = Date.now();
      meta.playCount = (meta.playCount || 0) + 1;
    });
  }

  rename(id, name) {
    return this.edit(id, (meta) => {
      meta.changed = Date.now();
      if (name.trim()) meta.displayName = name.trim();
      else delete meta.displayName;
    });
  }

  toggleFavorite(id) {
    return this.edit(id, (meta) => {
      meta.changed = Date.now();
      meta.isFavorite = !meta.isFavorite;
    });
  }

  /**
   * Takes over metadata from a backup or another device. The name and the
   * favorite come from where they were changed last.
   */
  mergeMetadata(other) {
    return this.exclusive(async () => {
      const before = JSON.stringify(this.metadata);
      for (const [id, theirs] of Object.entries(this.repairMetadata({ ...other }))) {
        const mine = this.metadata[id] || {};
        const newer = (theirs.changed || 0) > (mine.changed || 0) ? theirs : mine;
        const known = newer.changed ? newer : { ...theirs, ...mine };
        this.metadata[id] = {
          ...theirs,
          ...mine,
          displayName: known.displayName,
          isFavorite: newer.changed ? !!newer.isFavorite : !!(mine.isFavorite || theirs.isFavorite),
          playCount: Math.max(mine.playCount || 0, theirs.playCount || 0),
          lastPlayed: Math.max(mine.lastPlayed || 0, theirs.lastPlayed || 0),
        };
      }
      if (JSON.stringify(this.metadata) === before) return;
      await this.saveMetadata();
      this.changed();
    });
  }

  /** Deletes a game and the parts no other game uses. */
  remove(id) {
    return this.exclusive(async () => {
      const usedElsewhere = new Set(
        Object.entries(this.metadata)
          .filter(([other]) => other !== id && this.files.has(other))
          .flatMap(([, meta]) => meta.subCarts || []),
      );
      const ids = [id, ...this.partsOf(id).filter((part) => !usedElsewhere.has(part))];
      for (const each of ids) {
        try {
          await storage.remove(cartPath(each));
        } catch (e) {
          if (await storage.exists(cartPath(each))) throw e;
        }
        this.files.delete(each);
        this.forgetCover(each);
        delete this.metadata[each];
      }
      await this.saveMetadata();
      await this.saveIndex();
      this.changed();
    });
  }

  /** Deletes every cart and everything known about them. Keeps saves. */
  reset() {
    return this.exclusive(async () => {
      await storage.removeFolder(CARTS);
      await storage.ensureFolder(CARTS);
      [...this.files.keys()].forEach((id) => this.forgetCover(id));
      this.files.clear();
      this.metadata = {};
      await this.saveMetadata();
      await this.saveIndex();
      this.changed();
    });
  }

  forgetCover(id) {
    URL.revokeObjectURL(this.webCovers.get(id));
    this.webCovers.delete(id);
  }

  async saveMetadata() {
    // keep the previous version in case the app is closed while writing
    if (await storage.exists(METADATA_FILE)) {
      const old = await storage.readText(METADATA_FILE).catch(() => "");
      if (old.trim().endsWith("}")) await storage.writeText(`${METADATA_FILE}.bak`, old);
    }
    await storage.writeText(METADATA_FILE, JSON.stringify(this.metadata));
  }

  async saveIndex() {
    await storage.writeText(
      INDEX_FILE,
      JSON.stringify({ version: INDEX_VERSION, files: [...this.files.values()] }),
    );
  }
}

export const library = new Library();
