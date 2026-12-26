import { isBbsId } from "./bbs";
import { isCartFile } from "../library/names";
import { pageAddress, webAddress } from "./webAddress";

/** What an https address wants: a BBS cart, or the game of a page. */
function parseAddress(url) {
  if (/(^|\.)lexaloffle\.com$/.test(url.hostname)) {
    const pid = url.searchParams.get("pid");
    const file = /\/([a-z0-9_]+-\d+|\d+)\.p8\.png$/i.exec(url.pathname)?.[1];
    // a pid of only digits is the number of a post, which is not the cart's
    const id = pid && !/^\d+$/.test(pid) ? pid : file;
    if (id) return isBbsId(id) ? { bbsId: id.toLowerCase() } : null;
    const tid = url.searchParams.get("tid");
    const post = /^\d{1,9}$/.test(tid) ? `tid=${tid}` : /^\d{1,9}$/.test(pid) ? `pid=${pid}` : null;
    return post ? { web: `https://www.lexaloffle.com/bbs/?${post}` } : null;
  }
  const safe = webAddress(url);
  return safe ? { web: pageAddress(safe) } : null;
}

/**
 * What a link wants. Links come from anywhere, so nothing in them is trusted.
 *
 *   pocket8://play?id=celeste_classic_2-5    a BBS cart, downloaded if needed
 *   pocket8://play?cart=celeste.p8.png       a cart in the library
 *   pocket8://play?cart=...&continue=1       the same, from where it was left
 *   pocket8://play?url=https%3A%2F%2F...     the game of a page, or a cart file
 *   pocket8://                               just opens the app
 *   file:///.../celeste.p8.png               opened from another app
 *   https://...                              pasted: a BBS or itch.io page, or
 *                                            any other with a PICO-8 game
 *
 * @returns {{bbsId: string} | {web: string} | {cart: string, resume?: true} | {file: string} | null}
 */
export function parseLink(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol === "file:") return { file: link };
  if (url.protocol === "pocket8:") {
    // some systems turn pocket8://play into a path
    const action = url.host || url.pathname.replace(/^\/+/, "");
    if (action.replace(/\/$/, "") !== "play") return null;
    const id = url.searchParams.get("id")?.trim().replace(/^#/, "").replace(/\.p8\.png$/, "");
    if (id) return isBbsId(id) ? { bbsId: id.toLowerCase() } : null;
    const page = url.searchParams.get("url");
    if (page) return /^https:\/\//i.test(page) ? parseLink(page.trim()) : null;
    const cart = url.searchParams.get("cart");
    if (cart && isCartFile(cart.split("/").pop()) && !cart.split("/").includes("..")) {
      return { cart, ...(url.searchParams.has("continue") && { resume: true }) };
    }
    return null;
  }
  // pasted by the user. the BBS also answers without https
  const isBbs = url.protocol === "http:" && /(^|\.)lexaloffle\.com$/.test(url.hostname);
  return url.protocol === "https:" || isBbs ? parseAddress(url) : null;
}

/** A link that opens this game in Pocket8. */
export const linkTo = (game) => {
  if (game.bbsId) return `pocket8://play?id=${encodeURIComponent(game.bbsId)}`;
  if (game.source) return `pocket8://play?url=${encodeURIComponent(game.source)}`;
  return `pocket8://play?cart=${encodeURIComponent(game.id)}`;
};

/** The web page a game came from, or null. */
export function pageOf(game) {
  if (game.bbsId && isBbsId(game.bbsId)) return `https://www.lexaloffle.com/bbs/?pid=${game.bbsId}`;
  // may come from a backup or another device
  return game.source ? webAddress(game.source)?.href || null : null;
}

/** For the menu of the app's icon. */
export const linkToContinue = (game) => `pocket8://play?cart=${encodeURIComponent(game.id)}&continue=1`;
