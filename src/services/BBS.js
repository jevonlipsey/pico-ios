import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { fromBase64, toBase64 } from "../utils/bytes";
import { readCart } from "../cart/inspect";

const CARTS = "https://carts.lexaloffle.com";
const SITE = "https://www.lexaloffle.com";
const TIMEOUT = 20000;

// carts that games load by themselves are kept here, so a multicart game that
// was played once also works offline. not shown to the user
const cache = { directory: Directory.Library, folder: "bbs" };

/** "celeste_classic_2-5", or just digits for the oldest carts. */
export const isBbsId = (id) => /^[a-z0-9_]{1,64}(-\d{1,5})?$/i.test(id);
const isExact = (id) => /-\d+$/.test(id) || /^\d+$/.test(id);

async function get(url, type) {
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({
      url,
      responseType: type === "bytes" ? "arraybuffer" : "text",
      connectTimeout: TIMEOUT,
      readTimeout: TIMEOUT,
    });
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
    return type === "bytes" ? fromBase64(response.data) : String(response.data);
  }
  // in development vite forwards /bbs, which does not allow other origins
  const response = await fetch(url.replace(SITE, ""), {
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return type === "bytes"
    ? new Uint8Array(await response.arrayBuffer())
    : response.text();
}

const cached = async (name, encoding) => {
  try {
    const { data } = await Filesystem.readFile({
      path: `${cache.folder}/${name}`,
      directory: cache.directory,
      encoding,
    });
    return data;
  } catch {
    return null;
  }
};
const remember = (name, data, encoding) =>
  Filesystem.writeFile({
    path: `${cache.folder}/${name}`,
    directory: cache.directory,
    data,
    encoding,
    recursive: true,
  }).catch((e) => console.warn("[bbs] could not cache", name, e));

export function parseInfo(text) {
  const fields = {};
  for (const line of text.split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) fields[line.slice(0, colon)] = line.slice(colon + 1).trim();
  }
  return fields.lid ? fields : null;
}

export const bbs = {
  /**
   * Looks up a cart. The id may leave out the revision ("snekburd"), the
   * answer has the newest one. Returns null if there is no such cart.
   */
  async info(id) {
    if (!isBbsId(id)) return null;
    let text;
    try {
      text = await get(`${SITE}/bbs/cpost_lister3.php?nfo=1&version=000207e&lid=${id}`);
    } catch (e) {
      text = await cached(`${id}.nfo`, Encoding.UTF8);
      if (!text) throw e;
      return parseInfo(text);
    }
    const info = parseInfo(text);
    if (info) remember(`${id}.nfo`, text, Encoding.UTF8);
    return info;
  },

  /** Downloads a cart and makes sure it is one. */
  async download(id) {
    if (!isBbsId(id)) throw new Error("not a BBS cart id");
    let exact = id;
    if (!isExact(id)) {
      const info = await this.info(id);
      if (!info) throw new Error("no such cart");
      exact = info.lid;
    }
    let bytes;
    try {
      bytes = await get(`${CARTS}/${exact}.p8.png`, "bytes");
    } catch (e) {
      console.warn("[bbs] cart server failed, trying the site", e);
      bytes = await get(`${SITE}/bbs/get_cart.php?cat=7&lid=${exact}`, "bytes");
    }
    readCart(bytes);
    return { id: exact, bytes };
  },

  /** Like download, for carts that a running game asks for. */
  async downloadCached(id) {
    const name = `${id}.p8.png`;
    if (isExact(id)) {
      const data = await cached(name);
      if (typeof data === "string") return fromBase64(data);
    }
    const { id: exact, bytes } = await this.download(id);
    remember(`${exact}.p8.png`, toBase64(bytes));
    return bytes;
  },
};
