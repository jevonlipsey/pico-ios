/*
 * Which web addresses may be asked for. Links come from strangers, so nothing
 * may point at this device or at the network it is in. No imports: the dev
 * server uses this too.
 */

const PRIVATE = /(^|\.)(localhost|local|internal|lan|home\.arpa)$/;

/** The address as a URL if it is a public https one, or null. */
export function webAddress(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/\.$/, "");
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  // one word, or an IP address (every number form ends up as digits and dots)
  if (!host.includes(".") || host.startsWith("[") || /(^|\.)\d+$/.test(host) || PRIVATE.test(host)) return null;
  return url;
}

export const isItch = (url) => /(^|\.)itch\.io$/.test(new URL(url).hostname);

/** Sites whose links start right away. For others the user is asked first. */
export const isKnownSite = (url) => isItch(url) || /(^|\.)lexaloffle\.com$/.test(new URL(url).hostname);

/** The same page written two ways has to give the same string. */
export function pageAddress(url) {
  const page = new URL(url);
  page.hash = "";
  if (isItch(page)) {
    // what itch adds for tracking. "secret" opens pages that are not public
    if (!page.searchParams.has("secret")) page.search = "";
    page.pathname = page.pathname.replace(/\/+$/, "") || "/";
  }
  return page.href;
}
