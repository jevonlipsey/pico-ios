import { isBbsId } from "./bbs";
import { isCartFile } from "../library/names";

/**
 * What a link wants. Links come from anywhere, so nothing in them is trusted.
 *
 *   pocket8://play?id=celeste_classic_2-5    a BBS cart, downloaded if needed
 *   pocket8://play?cart=celeste.p8.png       a cart in the library
 *   pocket8://play?cart=...&continue=1       the same, from where it was left
 *   pocket8://                               just opens the app
 *   file:///.../celeste.p8.png               opened from another app
 *
 * @returns {{bbsId: string} | {cart: string, resume?: true} | {file: string} | null}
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
    const cart = url.searchParams.get("cart");
    if (cart && isCartFile(cart.split("/").pop()) && !cart.split("/").includes("..")) {
      return { cart, ...(url.searchParams.has("continue") && { resume: true }) };
    }
    return null;
  }
  // a page of the BBS, pasted by the user
  if (/(^|\.)lexaloffle\.com$/.test(url.host)) {
    const id = url.searchParams.get("pid") || /\/([a-z0-9_]+-\d+)\.p8\.png$/i.exec(url.pathname)?.[1];
    return id && isBbsId(id) ? { bbsId: id.toLowerCase() } : null;
  }
  return null;
}

/** A link that opens this game in Pocket8. */
export const linkTo = (game) =>
  game.bbsId
    ? `pocket8://play?id=${encodeURIComponent(game.bbsId)}`
    : `pocket8://play?cart=${encodeURIComponent(game.id)}`;

/** For the menu of the app's icon. */
export const linkToContinue = (game) => `pocket8://play?cart=${encodeURIComponent(game.id)}&continue=1`;
