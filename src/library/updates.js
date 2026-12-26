import { readCode } from "../cart/code";
import { decodeP8scii } from "../cart/p8scii";
import { readCart } from "../cart/inspect";
import { bbs, isBbsId } from "../services/bbs";
import { withoutRevision } from "./names";

/*
 * Newer revisions of BBS carts. "name-5" is revision 5 of "name", and the BBS
 * answers for "name" with the newest one. The oldest carts only have numbers:
 * those are looked up by the number of their thread (mid).
 */

/** What all revisions of a cart have in common. */
export const threadOf = ({ bbsId, bbsMid }) => (bbsMid || withoutRevision(bbsId)).toLowerCase();

export const revisionOrder = (bbsId) => Number(/(?:^|-)(\d+)$/.exec(bbsId)?.[1] ?? -1);

function isNewer(lid, own) {
  const isNumber = (id) => /^\d+$/.test(id);
  // a number and a name cannot be compared, but the BBS says which is current
  if (isNumber(lid) !== isNumber(own)) return true;
  return revisionOrder(lid) > revisionOrder(own);
}

/** The names a cart gives to cartdata(). */
function dataIds(bytes) {
  const code = decodeP8scii(readCode(readCart(bytes).rom));
  return new Set([...code.matchAll(/\bcartdata\s*\(?\s*["']([\w-]+)["']/g)].map((match) => match[1]));
}

/** Both use the same cartdata, which the engine keeps by that name and not per cart. */
export function sharesData(oldBytes, newBytes) {
  try {
    const old = [...dataIds(oldBytes)];
    const next = dataIds(newBytes);
    return old.length > 0 && old.every((id) => next.has(id));
  } catch {
    return false;
  }
}

/**
 * Asks the BBS whether there is a newer revision of a game in the library, and
 * downloads it if it is not here. Throws when that cannot be found out.
 * @returns {Promise<{status: "current"|"gone"} | {status: "here", id: string}
 *   | {status: "newer", lid: string, mid: string, bytes: Uint8Array, info: object, keepsData: boolean}>}
 */
export async function findUpdate(library, id) {
  const meta = library.metadata[id];
  const own = meta.bbsId.toLowerCase();
  const ask = (name) => bbs.info(name, { fresh: true });

  const thread = threadOf(meta);
  let info = await ask(thread);
  if (!info) return { status: "gone" };
  const mid = info.mid?.toLowerCase();
  // asked by the number of one revision, the answer is that revision
  if (mid && mid !== thread && isBbsId(mid)) info = (await ask(mid)) || info;

  const lid = info.lid.toLowerCase();
  if (!isNewer(lid, own)) return { status: "current" };
  const here = library.findBbs(lid);
  if (here) return { status: "here", id: here };

  const { bytes } = await bbs.download(lid);
  const keepsData = sharesData(await library.readBytes(id), bytes);
  return { status: "newer", lid, mid, bytes, info, keepsData };
}
