import { readCode } from "../cart/code";
import { decodeP8scii } from "../cart/p8scii";
import { inspectCart, readCart } from "../cart/inspect";

/*
 * When a cart is imported under the name of one that is here, but differs:
 *
 * It is a new version of the same game, which replaces the old one and keeps
 * its name and saves, if at least 40% of the lines of code are in both (all of
 * it may be, when only pictures or sounds changed), or if both name the same
 * title and the same author. The same web page as before also counts, the
 * library checks that itself.
 *
 * Otherwise it is another game that happens to have the same file name, and it
 * gets a name of its own. When in doubt nothing is replaced: a second entry
 * can be deleted, a replaced game is gone.
 */
const SHARED = 0.4;
// shorter lines, like "end", are in every game
const LINE = 6;

function describe(cart) {
  const code = decodeP8scii(readCode(cart.rom));
  const lines = new Set(code.split("\n").map((line) => line.trim()).filter((line) => line.length >= LINE));
  const { title, author } = inspectCart(cart);
  return { code, lines, title: title.toLowerCase(), author: author.toLowerCase() };
}

export function isNewVersion(oldBytes, newBytes) {
  let old;
  try {
    old = describe(readCart(oldBytes));
  } catch {
    // damaged, nothing to lose
    return true;
  }
  const next = describe(readCart(newBytes));
  if (old.title && old.author && old.title === next.title && old.author === next.author) return true;
  if (!old.lines.size) return !!old.code.trim() && old.code === next.code;
  const shared = [...old.lines].filter((line) => next.lines.has(line)).length;
  return shared / Math.max(old.lines.size, next.lines.size) >= SHARED;
}
