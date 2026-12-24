import { unzipSync } from "fflate";
import { inspectCart, readCart } from "../cart/inspect";
import { CartError, writeCartPng } from "../cart/rom";
import { drawCart } from "../cart/picture";
import { folderOf, importName } from "./names";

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
  const carts = new Map();
  const errors = [];

  const visit = (file, depth) => {
    try {
      if (isZip(file.bytes)) {
        if (depth > 1) return;
        const inside = unzip(file);
        const before = carts.size + errors.length;
        inside.forEach((f) => visit(f, depth + 1));
        if (carts.size + errors.length === before) {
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
      const id = folder ? `${folder}/${name}` : name;
      carts.set(id, { id, bytes, info });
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
  return { carts: [...carts.values()], errors };
}
