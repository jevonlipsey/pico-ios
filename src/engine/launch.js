import { bbs, isBbsId } from "../services/bbs";
import { inspectCart, readCart } from "../cart/inspect";
import { makeTestRom, TEST_CART } from "../cart/testCart";
import { directParts } from "../library/parts";
import { folderOf, stemOf } from "../library/names";

const withoutExtension = (id) => id.replace(/\.p8(\.png)?$/i, "");

/** The cart and everything it loads from files, however deep. */
async function collect(library, main) {
  const all = [...library.files.values()];
  const found = new Map();
  const queue = [main, ...library.partsOf(main).filter((id) => library.files.has(id))];
  while (queue.length) {
    const id = queue.shift();
    if (found.has(id)) continue;
    let cart;
    try {
      cart = readCart(await library.readBytes(id));
      cart.info = inspectCart(cart);
    } catch (e) {
      // a broken part may only matter much later, or never
      if (id === main) throw e;
      console.warn("[launch] skipping part", id, e);
      continue;
    }
    found.set(id, cart);
    queue.push(...directParts({ id, info: cart.info }, all, { id: main }));
  }
  return found;
}

/**
 * Decides how the engine starts a cart.
 *
 * Usually the cart and its parts are embedded, like in a web export. Carts
 * that load others from the BBS ("#id") are started the way the BBS does it,
 * because some of them check for that.
 */
export async function prepareLaunch(library, id, { param } = {}) {
  if (id === TEST_CART) {
    // it reads the mouse, and loads nothing
    return { id, param, devkit: true, fetch: async () => null, carts: [{ name: `${id}.p8`, rom: makeTestRom() }] };
  }
  if (!library.files.has(id)) throw new Error("This cart is not in your library.");
  const carts = await collect(library, id);
  const main = carts.get(id);
  const home = folderOf(id);
  const inHome = [...carts.keys()].filter((other) => !home || other.startsWith(`${home}/`));
  const usesBbs = main.info.refs.some((ref) => ref.startsWith("#"));

  const known = library.metadata[id]?.bbsId || stemOf(id);
  const bbsId = isBbsId(known) && /(^|-)\d+$/.test(known) ? known.toLowerCase() : null;
  const loadsFiles = [...carts].some(
    ([other, { info }]) =>
      other !== id &&
      [...info.refs, ...main.info.refs].some(
        (ref) => !ref.startsWith("#") && withoutExtension(ref) === withoutExtension(stemOf(other)),
      ),
  );

  // left if any of the carts asks for it, so right only when that is all they want
  const buttons = [...carts.values()].map((cart) => cart.info.mouse);
  const mouse = buttons.includes("left") ? "left" : buttons.includes("right") ? "right" : null;
  // our cursor shows by itself only where no cart that reads the mouse draws one
  const pointing = [...carts.values()].filter((cart) => cart.info.mouse);
  const noCursor = !!pointing.length && pointing.every((cart) => cart.info.noCursor);
  const launch = { id, param, mouse, noCursor, devkit: main.info.devkit, fetch: createFetch(library, id, bbsId) };
  if (bbsId && usesBbs && !loadsFiles) return { ...launch, bbsId };

  const names = new Map();
  for (const other of inHome) {
    const path = home ? other.slice(home.length + 1) : other;
    names.set(`${withoutExtension(path).toLowerCase()}.p8`, carts.get(other).rom);
  }
  // load("b.p8.png") only finds a cart with exactly that name
  for (const { info } of carts.values()) {
    for (const ref of info.refs) {
      const rom = names.get(ref.replace(/\.png$/, ""));
      if (ref.endsWith(".p8.png") && rom) names.set(ref, rom);
    }
  }
  return { ...launch, carts: [...names].map(([name, rom]) => ({ name, rom })) };
}

/** Answers what the engine would ask the BBS, from the device if possible. */
function createFetch(library, mainId, mainBbsId) {
  const local = (id) => (id === mainBbsId ? mainId : library.findBbs(id));

  return async (address) => {
    const url = new URL(address, "https://www.lexaloffle.com");
    const query = url.searchParams;
    const id = (
      query.get("lid") || url.pathname.split("/").pop().replace(/\.p8\.png$/, "")
    ).toLowerCase();
    if (!isBbsId(id)) return null;

    const here = local(id);
    if (query.has("nfo")) {
      if (here) {
        const game = library.game(library.files.get(here));
        const lid = game.bbsId || stemOf(here);
        return new TextEncoder().encode(
          `lid:${lid}\nmid:${lid}\ntitle:${game.name}\nauthor:${game.author}\n`,
        );
      }
      const info = await bbs.info(id);
      if (!info) return null;
      return new TextEncoder().encode(
        Object.entries(info).map(([k, v]) => `${k}:${v}\n`).join(""),
      );
    }
    return here ? library.readBytes(here) : bbs.downloadCached(id);
  };
}
