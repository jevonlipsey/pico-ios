import { folderOf, stemOf, withoutRevision } from "./names";

/*
 * Works out which carts belong together. A cart names the others it loads, so
 * that is what decides, not similar file names.
 *
 * `carts` is a list of { id, info } where info comes from inspectCart.
 */

const bare = (name) => name.replace(/^#/, "").replace(/\.p8(\.png)?$/, "").toLowerCase();

/**
 * Ids of the carts that `cart` loads directly. File names count from the
 * folder of the cart, or of the cart the game started with.
 */
export function directParts(cart, carts, start = cart) {
  const { refs = [], prefixes = [], usesLoad } = cart.info || {};
  if (!usesLoad) return [];
  const bases = [...new Set([folderOf(cart.id), folderOf(start.id)])].map((folder) =>
    folder ? `${folder.toLowerCase()}/` : "",
  );
  const posts = refs.filter((ref) => ref.startsWith("#")).map(bare);
  const files = refs.filter((ref) => !ref.startsWith("#")).flatMap((ref) => bases.map((b) => b + bare(ref)));
  const numbered = prefixes.flatMap((prefix) => bases.map((b) => b + bare(prefix)));

  return carts
    .filter(({ id }) => {
      if (id === cart.id) return false;
      const stem = stemOf(id).toLowerCase();
      const path = id.replace(/\.p8(\.png)?$/i, "").toLowerCase();
      return (
        files.includes(path) ||
        // a BBS reference may leave out the revision
        posts.some((post) => stem === post || withoutRevision(stem) === withoutRevision(post)) ||
        // "level_"..n
        numbered.some((p) => path.startsWith(p) && /^\w{1,3}$/.test(path.slice(p.length)))
      );
    })
    .map(({ id }) => id);
}

/** Every cart reachable from `cart`, not including itself. */
export function allParts(cart, carts) {
  const byId = new Map(carts.map((c) => [c.id, c]));
  const seen = new Set([cart.id]);
  const queue = [cart];
  while (queue.length) {
    const current = queue.shift();
    for (const id of directParts(current, carts, cart)) {
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(byId.get(id));
    }
  }
  seen.delete(cart.id);
  return [...seen];
}

const looksLikeStart = (id) => /title|main|menu|start|boot|intro/.test(stemOf(id));

/**
 * Groups carts into games: [{ main, parts }]. Carts often load each other in
 * a circle, so the start is the one that reaches the most others, unless it is
 * known.
 */
export function groupCarts(carts, isStart = () => false) {
  const reach = new Map(carts.map((c) => [c.id, allParts(c, carts)]));
  const loadedByOthers = new Set(carts.flatMap((c) => directParts(c, carts)));

  const order = [...carts].sort(
    (a, b) =>
      isStart(b.id) - isStart(a.id) ||
      reach.get(b.id).length - reach.get(a.id).length ||
      loadedByOthers.has(a.id) - loadedByOthers.has(b.id) ||
      looksLikeStart(b.id) - looksLikeStart(a.id) ||
      stemOf(a.id).length - stemOf(b.id).length ||
      a.id.localeCompare(b.id),
  );

  const mains = new Set();
  const isPart = new Set();
  const groups = [];
  for (const cart of order) {
    if (isPart.has(cart.id)) continue;
    // two games may share a part
    const parts = reach.get(cart.id).filter((id) => !mains.has(id));
    mains.add(cart.id);
    parts.forEach((id) => isPart.add(id));
    groups.push({ main: cart.id, parts });
  }
  return groups;
}
