import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { fromBase64 } from "../utils/bytes";

const SITE = "https://www.lexaloffle.com";
const TIMEOUT = 20000;

/*
 * Requests to other sites. On the device they are native, so no site can
 * refuse them for their origin. In development the dev server makes them.
 */

/** @returns {Promise<{data: string|Uint8Array, url: string}>} url is where redirects led */
export async function getPage(url, type) {
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({
      url,
      responseType: type === "bytes" ? "arraybuffer" : "text",
      connectTimeout: TIMEOUT,
      readTimeout: TIMEOUT,
    });
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
    const data = type === "bytes" ? fromBase64(response.data) : String(response.data);
    return { data, url: response.url || url };
  }
  // vite forwards /bbs to the BBS and /__web to anything else, see vite.config.js
  let target = url;
  if (url.startsWith(SITE)) target = url.slice(SITE.length);
  else if (import.meta.env.DEV && !/^https:\/\/[^/]*\.lexaloffle\.com\//.test(url)) {
    target = `/__web?url=${encodeURIComponent(url)}`;
  }
  const response = await fetch(target, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = type === "bytes" ? new Uint8Array(await response.arrayBuffer()) : await response.text();
  return { data, url: response.headers.get("x-final-url") || url };
}

export const get = async (url, type) => (await getPage(url, type)).data;
