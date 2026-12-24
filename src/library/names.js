const EXTENSIONS = /(\.p8\.png|\.p8|\.png|\.lua|\.txt)$/i;

export const isCartFile = (name) =>
  !name.startsWith(".") && /\.p8(\.png)?$/i.test(name);

export const stemOf = (path) => path.split("/").pop().replace(EXTENSIONS, "");

export const folderOf = (path) => path.split("/").slice(0, -1).join("/");

/** Revision numbers are only part of names that look like BBS ids. */
export const withoutRevision = (stem) => stem.replace(/^([a-z0-9_]+)-\d+$/i, "$1");

export const capitalized = (text) => text && text.charAt(0).toUpperCase() + text.slice(1);

/** "my_1st_game-2.p8.png" -> "My 1st game" */
export function nameFromFile(path) {
  const stem = stemOf(path);
  const words = withoutRevision(stem).replace(/[_\s]+/g, " ").trim() || stem;
  return capitalized(words);
}

/** Older versions stored this as if the user had typed it. */
export function legacyName(filename) {
  let stem = filename.toLowerCase().replace(EXTENSIONS, "");
  for (let previous = ""; stem !== previous; ) {
    previous = stem;
    stem = stem.replace(
      /(_\d+|_title|_boot|_sfx|_data|_main|_cart|_font|game|title)$/i,
      "",
    );
  }
  const name = stem.replace(/_/g, " ").trim();
  return capitalized(name);
}

// what phones and browsers call a picture that lost its name
const MEANINGLESS =
  /^(image|img|photo|picture|cart|untitled|unknown|download|file|screenshot|pasted.*)?[\s_-]*(\(?\d*\)?)$|^img[_-]\w+$|^[0-9a-f]{8}-[0-9a-f-]{20,}$|^[0-9a-f]{24,}$/i;

const slug = (text) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

/**
 * File name to store an imported cart under. Lower case, because carts refer
 * to each other in lower case and iOS file names are case sensitive.
 */
export function importName(original, title, hash) {
  let stem = original
    .split("/")
    .pop()
    .toLowerCase()
    // "game.p8 (1).png", "game.p8.png.png" and similar
    .replace(/\.p8(\s*\(\d+\))?(\.png)+$/, "")
    .replace(EXTENSIONS, "")
    .replace(/\s*\(\d+\)$/, "")
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, "_")
    .trim();
  // oldest BBS carts are named with digits only, so keep those
  const isOldBbsCart = /^\d{4,6}$/.test(stem) && /\.p8/i.test(original);
  if (!isOldBbsCart && MEANINGLESS.test(stem)) stem = slug(title) || `cart_${hash}`;
  return `${stem}.p8.png`;
}

/** Makes "My_1st-Game 1.32" and "my 1st game 1 32" the same. */
export const searchable = (text) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[\s_\-.,/]+/g, " ")
    .trim();

export function matchesSearch(game, query) {
  const wanted = searchable(query);
  if (!wanted) return true;
  return [game.name, stemOf(game.id), game.author || "", game.folder || ""].some((text) =>
    searchable(text).includes(wanted),
  );
}
