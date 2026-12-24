import { CARTDATA, storage } from "../services/storage";

/*
 * What games save themselves (cartdata). The engine keeps it in IndexedDB,
 * which iOS may clear and which nobody can back up. So every change is copied
 * to Saves/cartdata, and copied back when that has something newer.
 */
const FOLDER = "/user_data/cdata";
const isCartdata = (name) => /^[\w-]+\.p8d\.txt$/.test(name);

// contents that are known to be the same in both places
const synced = new Map();
let writing = Promise.resolve();

function list(FS) {
  try {
    return FS.readdir(FOLDER).filter(isCartdata);
  } catch {
    return [];
  }
}

const readEngine = (FS, name) => FS.readFile(`${FOLDER}/${name}`, { encoding: "utf8" });

/** Before a game starts: takes over files that are newer outside. */
export async function restoreCartdata(FS) {
  await writing;
  const inEngine = new Set(list(FS));
  for (const file of await storage.list(CARTDATA)) {
    if (file.isFolder || !isCartdata(file.name)) continue;
    const path = `${FOLDER}/${file.name}`;
    try {
      const outside = await storage.readText(`${CARTDATA}/${file.name}`);
      if (inEngine.has(file.name)) {
        const mine = readEngine(FS, file.name);
        if (mine === outside) {
          synced.set(file.name, mine);
          continue;
        }
        if (FS.stat(path).mtime.getTime() >= file.mtime) continue;
      }
      if (!outside.trim()) continue;
      FS.mkdirTree?.(FOLDER);
      FS.writeFile(path, outside, { encoding: "utf8" });
      synced.set(file.name, outside);
    } catch (e) {
      console.warn("[cartdata] could not restore", file.name, e);
    }
  }
  mirrorCartdata(FS);
}

/** After a game saved: copies what changed. */
export function mirrorCartdata(FS) {
  const changed = [];
  for (const name of list(FS)) {
    const text = readEngine(FS, name);
    if (text && synced.get(name) !== text) changed.push([name, text]);
  }
  writing = writing.then(async () => {
    for (const [name, text] of changed) {
      try {
        await storage.writeText(`${CARTDATA}/${name}`, text);
        synced.set(name, text);
      } catch (e) {
        console.warn("[cartdata] could not copy", name, e);
      }
    }
  });
  return writing;
}
