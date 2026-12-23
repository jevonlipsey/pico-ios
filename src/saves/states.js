import { SAVES, storage } from "../services/storage";
import { decodeState, encodeState, readStateHeader } from "./stateFile";

/** The part of the file name that says which game a state belongs to. */
export const saveKey = (id) => id.replace(/\.p8(\.png)?$/i, "").replaceAll("/", "__");

const PATTERN = /^(.+)_(auto|manual)(?:_(\d+))?\.state$/i;

function parse(file) {
  const match = PATTERN.exec(file.name);
  if (!match) return null;
  const [, key, kind, slot] = match;
  return {
    file: file.name,
    key: key.toLowerCase(),
    isAuto: kind.toLowerCase() === "auto",
    slot: Number(slot) || 0,
    size: file.size,
    mtime: file.mtime,
  };
}

const TEMPORARY = /^\.(.+\.state)\.tmp$/;

/*
 * If the app was closed while saving, the state may be complete under its
 * temporary name only. Done once, before anything is saved again.
 */
let recovered = null;
async function recover() {
  const files = await storage.listStrict(SAVES);
  const names = new Set(files.map((f) => f.name));
  for (const { name } of files) {
    const target = TEMPORARY.exec(name)?.[1];
    if (!target) continue;
    const path = `${SAVES}/${name}`;
    const isComplete = async () => !!(await decodeState(await storage.readBytes(path))).heap;
    if (!names.has(target) && (await isComplete().catch(() => false))) {
      await storage.rename(path, `${SAVES}/${target}`);
    } else {
      await storage.remove(path);
    }
  }
}
const ready = () => (recovered ??= recover().catch((e) => console.error("[saves] recovering failed", e)));

let saving = Promise.resolve();

export const states = {
  /** All save states, newest first. Fails if the folder cannot be read. */
  async all() {
    // leaving a game saves it, and it may be opened again right away
    await saving;
    return this.list();
  },

  async list() {
    await ready();
    const files = await storage.listStrict(SAVES);
    return files
      .filter((f) => !f.isFolder)
      .map(parse)
      .filter(Boolean)
      .sort((a, b) => b.mtime - a.mtime);
  },

  async of(id) {
    const key = saveKey(id).toLowerCase();
    return (await this.all()).filter((state) => state.key === key);
  },

  /** Saves to the next free slot, or over the automatic one. One after another. */
  save(id, snapshot, options) {
    const result = saving.then(() => this.write(id, snapshot, options));
    saving = result.catch(() => {});
    return result;
  },

  async write(id, snapshot, { auto = false } = {}) {
    await ready();
    let name = `${saveKey(id)}_auto.state`;
    let slot = 0;
    if (!auto) {
      const key = saveKey(id).toLowerCase();
      const slots = (await this.list()).filter((s) => s.key === key).map((s) => s.slot);
      slot = Math.max(0, ...slots) + 1;
      name = `${saveKey(id)}_manual_${slot}.state`;
    }
    const bytes = await encodeState({ cart: id, savedAt: Date.now(), ...snapshot });
    // a full disk or a closed app must not destroy the previous state
    const temporary = `${SAVES}/.${name}.tmp`;
    await storage.writeBytes(temporary, bytes);
    if (await storage.exists(`${SAVES}/${name}`)) await storage.remove(`${SAVES}/${name}`);
    await storage.rename(temporary, `${SAVES}/${name}`);
    return { file: name, slot };
  },

  async load(file) {
    await saving;
    return decodeState(await storage.readBytes(`${SAVES}/${file}`));
  },

  /** Picture of the moment it was saved, if it has one. */
  async screenshot(file) {
    return readStateHeader(await storage.readBytes(`${SAVES}/${file}`))?.screenshot || null;
  },

  remove: (file) => storage.remove(`${SAVES}/${file}`),
  uri: (file) => storage.uri(`${SAVES}/${file}`),
};
