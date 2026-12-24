import { sameBytes } from "../utils/bytes";

const DEVICES = "Devices";
const FOLDERS = [
  { path: "Carts", deep: true, accepts: (name) => /\.p8(\.png)?$/i.test(name) },
  { path: "Saves", accepts: (name) => /\.state$/i.test(name) },
  { path: "Saves/cartdata", accepts: (name) => /^[\w-]+\.p8d\.txt$/.test(name) },
];
const SLOT = /_manual_(\d+)\.state$/i;

async function listAll(place) {
  const found = new Map();
  const visit = async ({ path, deep, accepts }) => {
    for (const entry of await place.list(path)) {
      if (entry.name.startsWith(".")) continue;
      const full = `${path}/${entry.name}`;
      if (!entry.isFolder) {
        if (accepts(entry.name)) found.set(full, { size: entry.size, mtime: entry.mtime });
      } else if (deep) {
        await visit({ path: full, deep, accepts });
      }
    }
  };
  for (const folder of FOLDERS) await visit(folder);
  return found;
}

/*
 * Keeps carts and saves the same in this app and in a folder that several
 * devices share, like one in iCloud Drive.
 *
 * What both sides looked like after the last time is remembered, so it is
 * known which side changed. If both did, the newer file wins, except that save
 * slots are all kept.
 *
 * A file that is missing may just not have arrived yet. So it is only deleted
 * here if another device says that it deleted it. Every device writes that,
 * and its library.json, to a file of its own: nobody writes to the same file.
 *
 * Both places have list, readBytes, writeBytes and remove, and their list has
 * to fail rather than leave something out.
 */
export class Sync {
  /**
   * @param {object} options
   * @param options.local the app's own files
   * @param options.remote the shared folder
   * @param options.record { load(), save(data) } what is remembered
   * @param {string} options.device id of this device
   * @param options.library { read(), merge(metadata) }
   * @param {() => boolean} [options.shouldStop]
   */
  constructor({ local, remote, record, device, library, shouldStop = () => false }) {
    Object.assign(this, { local, remote, record, device, library, shouldStop });
  }

  /** @returns {Promise<{received: string[], sent: string[], removed: string[], failed: string[], stopped: boolean}>} */
  async run() {
    const result = { received: [], sent: [], removed: [], failed: [], stopped: false };
    const memory = { files: {}, deleted: {}, ...this.record.load() };
    const here = await listAll(this.local);
    const there = await listAll(this.remote);
    const others = await this.readDevices();
    const deletedByOthers = new Set(others.flatMap((other) => Object.keys(other.deleted || {})));

    const paths = new Set([...here.keys(), ...there.keys(), ...Object.keys(memory.files)]);
    try {
      for (const path of [...paths].sort()) {
        if (this.shouldStop()) {
          result.stopped = true;
          break;
        }
        try {
          await this.syncFile(path, { here, there, memory, deletedByOthers, result });
        } catch (e) {
          console.warn("[sync] failed", path, e);
          result.failed.push(path);
          if (result.failed.length >= 5) throw new Error("The folder cannot be reached right now.", { cause: e });
        }
      }
    } finally {
      this.record.save(memory);
    }

    if (!result.stopped) {
      const carts = new Set([...here.keys()].map((path) => path.replace(/^Carts\//, "")));
      for (const { library = {} } of others) {
        await this.library.merge(Object.fromEntries(Object.entries(library).filter(([id]) => carts.has(id))));
      }
      await this.writeDevice(memory);
    }
    return result;
  }

  async syncFile(path, { here, there, memory, deletedByOthers, result }) {
    const mine = here.get(path);
    const theirs = there.get(path);
    const known = memory.files[path];
    const changedHere = mine && mine.mtime !== known?.here;
    const changedThere = theirs && theirs.mtime !== known?.there;

    const remember = (hereTime, thereTime) => {
      memory.files[path] = { here: hereTime, there: thereTime };
      delete memory.deleted[path];
    };
    const send = async () => {
      const bytes = await this.local.readBytes(path);
      remember(mine.mtime, await this.write(this.remote, path, bytes));
      result.sent.push(path);
    };
    const receive = async () => {
      const bytes = await this.remote.readBytes(path);
      // still downloading, or damaged
      if (bytes.length !== theirs.size) throw new Error("incomplete file");
      const time = await this.write(this.local, path, bytes);
      remember(time, theirs.mtime);
      here.set(path, { size: bytes.length, mtime: time });
      result.received.push(path);
    };

    if (mine && theirs) {
      if (!changedHere && !changedThere) return;
      if (!changedThere) return send();
      if (!changedHere) return receive();
      if (await this.isSame(path, mine, theirs)) return remember(mine.mtime, theirs.mtime);
      if (SLOT.test(path)) {
        await this.moveToFreeSlot(path, { here, there, memory, result });
        return receive();
      }
      return mine.mtime > theirs.mtime ? send() : receive();
    }
    if (mine) {
      if (!known || changedHere || !deletedByOthers.has(path)) return send();
      await this.local.remove(path);
      here.delete(path);
      delete memory.files[path];
      result.removed.push(path);
      return;
    }
    if (theirs) {
      // new, or changed elsewhere since it was deleted here
      if (!known || changedThere) return receive();
      await this.remote.remove(path);
      memory.deleted[path] = Date.now();
    }
    delete memory.files[path];
  }

  async isSame(path, mine, theirs) {
    if (mine.size !== theirs.size) return false;
    // the name of a cart already says what it is, so do not download it
    if (path.startsWith("Carts/")) return true;
    return sameBytes(await this.local.readBytes(path), await this.remote.readBytes(path));
  }

  /** Two devices used the same slot. Both saves stay. */
  async moveToFreeSlot(path, { here, there, memory, result }) {
    const base = path.replace(SLOT, "");
    let slot = 1;
    for (const other of [...here.keys(), ...there.keys()]) {
      if (other.replace(SLOT, "") === base && SLOT.test(other)) slot = Math.max(slot, Number(SLOT.exec(other)[1]) + 1);
    }
    const free = `${base}_manual_${slot}.state`;
    const bytes = await this.local.readBytes(path);
    const time = await this.write(this.local, free, bytes);
    here.set(free, { size: bytes.length, mtime: time });
    memory.files[free] = { here: time, there: await this.write(this.remote, free, bytes) };
    there.set(free, { size: bytes.length, mtime: memory.files[free].there });
    result.sent.push(free);
  }

  /** Returns the time the file has afterwards. */
  async write(place, path, bytes) {
    await place.writeBytes(path, bytes);
    const [folder, name] = [path.slice(0, path.lastIndexOf("/")), path.slice(path.lastIndexOf("/") + 1)];
    const written = (await place.list(folder)).find((entry) => entry.name === name);
    if (written?.size !== bytes.length) throw new Error("the file was not written");
    return written.mtime;
  }

  async readDevices() {
    const devices = [];
    for (const { name } of await this.remote.list(DEVICES)) {
      if (!name.endsWith(".json") || name === `${this.device}.json`) continue;
      try {
        devices.push(JSON.parse(new TextDecoder().decode(await this.remote.readBytes(`${DEVICES}/${name}`))));
      } catch (e) {
        console.warn("[sync] could not read", name, e);
      }
    }
    return devices.filter((device) => device && typeof device === "object");
  }

  async writeDevice(memory) {
    const path = `${DEVICES}/${this.device}.json`;
    const bytes = new TextEncoder().encode(
      JSON.stringify({ version: 1, deleted: memory.deleted, library: this.library.read() }),
    );
    const old = await this.remote.readBytes(path).catch(() => null);
    if (!old || !sameBytes(old, bytes)) await this.remote.writeBytes(path, bytes);
  }
}
