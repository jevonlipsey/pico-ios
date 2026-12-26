import { unzipSync } from "fflate";
import { inspectCart, readCart } from "../cart/inspect";
import { CartError, writeCartPng } from "../cart/rom";
import { drawCart } from "../cart/picture";
import { folderOf, importName, numbered, stemOf } from "./names";
import { sameBytes } from "../utils/bytes";

const isZip = (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
const MAX_UNPACKED = 64 * 1024 * 1024;

/** Short fingerprint, only used to name carts that have no name. */
function hashOf(bytes) {
  let hash = 0x811c9dc5;
  for (const b of bytes) hash = Math.imul(hash ^ b, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 6);
}

function unzip(file) {
  let total = 0;
  const entries = unzipSync(file.bytes, {
    filter: ({ name, originalSize }) => {
      const base = name.split("/").pop();
      if (name.includes("__MACOSX") || base.startsWith(".")) return false;
      if (!/\.(p8|png|zip)$/i.test(base)) return false;
      total += originalSize;
      if (total > MAX_UNPACKED) throw new CartError("This zip is too large.");
      return true;
    },
  });
  let files = Object.entries(entries).map(([name, bytes]) => ({
    name,
    bytes,
    // pictures that are not carts are normal in a zip
    optional: true,
  }));
  // most zips have one folder at the top. what is inside may matter to the cart
  const top = files[0]?.name.split("/")[0];
  if (files.length && files.every((f) => f.name.startsWith(`${top}/`))) {
    files = files.map((f) => ({ ...f, name: f.name.slice(top.length + 1) }));
  }
  return files;
}

const safeFolder = (path) =>
  folderOf(path)
    .split("/")
    .map((part) => part.toLowerCase().replace(/[\\:*?"<>|]|^\.+/g, "_"))
    .filter(Boolean)
    .join("/");

/**
 * Turns picked, dropped or pasted files into carts that can be stored.
 * Never throws for a bad file; it goes to `errors` so the rest still import.
 *
 * @param {{name: string, bytes: Uint8Array}[]} files
 * @returns {{carts: {id, bytes, info}[], errors: {name, message}[]}}
 */
export function prepareImport(files) {
  const carts = [];
  const errors = [];

  const visit = (file, depth) => {
    try {
      if (isZip(file.bytes)) {
        if (depth > 1) return;
        const inside = unzip(file);
        const before = carts.length + errors.length;
        inside.forEach((f) => visit(f, depth + 1));
        if (carts.length + errors.length === before) {
          throw new CartError("There are no .p8.png or .p8 carts in this zip.");
        }
        return;
      }

      const cart = readCart(file.bytes);
      const info = inspectCart(cart);
      // text carts are stored as pictures, so everything else handles one kind
      const bytes = cart.image
        ? file.bytes
        : writeCartPng(cart.rom, drawCart(cart.label), cart.version || undefined);
      const folder = depth ? safeFolder(file.name) : "";
      const name = importName(file.name, info.title, hashOf(cart.rom));
      const original = file.name.split("/").pop().toLowerCase().replace(/(\.p8)?(\.png)?$/, "");
      carts.push({ id: folder ? `${folder}/${name}` : name, original, bytes, info });
    } catch (e) {
      if (file.optional && !/\.p8(\.png)?$/i.test(file.name)) return;
      if (!(e instanceof CartError)) console.error("[import]", file.name, e);
      errors.push({
        name: file.name.split("/").pop(),
        message: e instanceof CartError ? e.message : "This file could not be read.",
      });
    }
  };

  files.forEach((file) => visit(file, 0));
  return { carts: separate(keepLoaded(carts)), errors };
}

/** A name that says nothing still has to stay if another cart loads it. */
function keepLoaded(carts) {
  const loaded = new Set(
    carts.flatMap((c) => (c.info.refs || []).map((ref) => ref.toLowerCase().replace(/\.p8(\.png)?$/, ""))),
  );
  return carts.map(({ original, ...cart }) => {
    if (stemOf(cart.id) === original || !loaded.has(original)) return cart;
    const folder = folderOf(cart.id);
    return { ...cart, id: `${folder ? `${folder}/` : ""}${original}.p8.png` };
  });
}

/** Two different files of one import with the same name both stay. */
function separate(carts) {
  const byId = new Map();
  for (const cart of carts) {
    let id = cart.id;
    for (let n = 2; byId.has(id) && !sameBytes(byId.get(id).bytes, cart.bytes); n++) id = numbered(cart.id, n);
    byId.set(id, { ...cart, id });
  }
  return [...byId.values()];
}

/**
 * The carts of a web export. Several keep their names, in a folder named after
 * the page, because they load each other by them. The first one starts.
 *
 * @param {{name: string, rom: Uint8Array}[]} roms
 * @param {string} name of the page
 */
export function prepareExport(roms, name, label) {
  const picture = drawCart(label);
  return roms.map(({ name: own, rom }) => {
    const bytes = writeCartPng(rom, picture);
    const id = roms.length === 1 ? `${name}.p8.png` : `${name}/${own.replace(/(\.p8)?(\.png)?$/, ".p8.png")}`;
    return { id, bytes, info: inspectCart(readCart(bytes)) };
  });
}
