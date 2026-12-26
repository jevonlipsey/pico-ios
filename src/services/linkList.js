/*
 * A pasted list of games: finding the links in any text, and adding the chosen
 * ones one after the other.
 */
const MAX_LINKS = 300;
const MAX_NAME = 80;
const PAUSE = 1000; // between two downloads, to be kind to the sites
const OFFLINE_AFTER = 3; // network errors in a row

// in this order: a markdown link, an address, an id as PICO-8 players write it
const ADDRESS = String.raw`(?:(?:https?|pocket8):\/\/|(?:www\.|(?:[a-z0-9-]+\.itch\.io|lexaloffle\.com)\/))[^\s<>"'\x60]+`;
const LINK = new RegExp(
  String.raw`\[([^\]\n]{0,200})\]\(\s*<?(${ADDRESS}?)>?(?:\s+"[^"\n]*")?\s*\)|(${ADDRESS})|#([a-z0-9_]+-\d{1,5})(?![\w-])`,
  "gi",
);

/** Without the punctuation of the sentence around it. */
function trimAddress(address, before) {
  const count = (c) => address.split(c).length - 1;
  for (;;) {
    const last = address.slice(-1);
    const isOutside =
      ".,;:!?*~|。、，）".includes(last) ||
      (last === "_" && before.endsWith("_")) ||
      (last === ")" && count(")") > count("(")) ||
      (last === "]" && count("]") > count("[")) ||
      (last === "}" && count("}") > count("{"));
    if (!isOutside) return address;
    address = address.slice(0, -1);
  }
}

/** Part of a longer word, so no id and no address. No lookbehind before iOS 16.4. */
function isInWord(line, { 0: found, index }) {
  if (found.startsWith("[") || found.includes("://")) return false;
  return (found.startsWith("#") ? /[\w&?=/#]/ : /[\w.@/-]/).test(line.charAt(index - 1));
}

/** The words next to a link, without list and markdown decoration. */
function clean(text) {
  return text
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/^(?:\s*(?:[-*+•·>#|]+|\d{1,3}[.)](?=\s)|\[[ x]?\]))+/i, "")
    .replace(/^[\s:|)\]}\-–—,.;=>→]+|[\s:|([{\-–—,;=<→]+$/g, "")
    .replace(/^([*_])(.+)\1$/, "$2")
    .trim();
}

/** "Peak of Empires by taxicomics" is a title and who made it. */
function split(text) {
  let name = clean(text);
  if (/^(and|or|also|here|link|&|\/)?$/i.test(name)) name = "";
  const by = /^(.*\S)\s+(by\s+\S.{0,60})$/i.exec(name);
  const title = by ? clean(by[1]) : /^by\s/i.test(name) ? "" : name;
  const hint = by ? by[2] : title ? "" : name;
  return { title: title.slice(0, MAX_NAME).trim(), hint };
}

/** Something to call a link that has no words next to it. */
function nameOf({ bbsId, web }) {
  if (bbsId) return bbsId.replace(/-\d+$/, "");
  const url = new URL(web);
  const thread = url.searchParams.get("tid");
  const post = url.searchParams.get("pid");
  if (thread) return `BBS thread ${thread}`;
  if (post) return `BBS post ${post}`;
  const last = url.pathname.split("/").filter(Boolean).pop();
  return (last || url.hostname).replace(/[-_]+/g, " ").slice(0, MAX_NAME);
}

/** The same for every way of writing the address of one page. */
function keyOf({ bbsId, web }) {
  if (bbsId) return `bbs:${bbsId.toLowerCase()}`;
  const { hostname, pathname, search } = new URL(web);
  return `${hostname.replace(/^www\./, "")}${pathname.replace(/\/+$/, "")}${search}`;
}

/**
 * The games in a text, in order and each only once. Only what parseLink takes
 * for a game on the BBS or the web: a list must not name files on this device.
 *
 * @param {string} text
 * @param {(link: string) => ({bbsId?: string, web?: string} | null)} parseLink
 * @returns {{url: string, title: string, hint: string}[]}
 */
export function findLinks(text, parseLink) {
  const found = new Map();
  let above = ""; // the line before, for a link that stands alone
  for (const line of String(text).split(/\r\n?|\n/)) {
    const matches = [...line.matchAll(LINK)].filter((match) => !isInWord(line, match));
    let from = 0;
    for (const [i, match] of matches.entries()) {
      const [whole, label, marked, bare, id] = match;
      const end = match.index + whole.length;
      const before = line.slice(from, match.index);
      const after = line.slice(end, matches[i + 1]?.index);
      from = end;

      let url = id ? `pocket8://play?id=${id}` : trimAddress(marked || bare, before);
      if (!/^[a-z0-9]+:\/\//i.test(url)) url = `https://${url}`;
      url = url.replace(/^http:/i, "https:");
      const link = parseLink(url);
      if (!link?.bbsId && !link?.web) continue;
      const key = keyOf(link);
      if (found.has(key)) continue;

      let { title, hint } = split(label && !/:\/\//.test(label) ? label : before);
      const byAfter = /^[\s,(\-–—]*(by\s+[^()|]{1,60}?)[\s).,;]*$/i.exec(after.replace(/\*\*|__|`/g, ""))?.[1];
      // words after a link belong to it only when no other link follows
      if (!title && matches.length === 1 && !byAfter) ({ title, hint } = split(after));
      if (!title && matches.length === 1) title = split(above).title;
      found.set(key, { url, title: title || nameOf(link), hint: hint || byAfter || "" });
      if (found.size === MAX_LINKS) return [...found.values()];
    }
    above = matches.length ? "" : line;
  }
  return [...found.values()];
}

/** Whether the site was not reached at all, on the web or natively. */
export const isNetworkError = (error) =>
  error?.name === "TimeoutError" ||
  /NSURLErrorDomain|UnknownHost|SocketTimeout|ConnectException/.test(error?.code) ||
  /failed to fetch|load failed|networkerror|offline|timed out|network connection/i.test(error?.message);

function reasonFor(error) {
  if (isNetworkError(error)) return "Could not reach the site";
  const message = error?.message || "";
  if (/no such cart|HTTP 404/.test(message)) return "This game does not exist";
  const status = /^HTTP (\d+)/.exec(message)?.[1];
  if (status) return `The site answered with an error (${status})`;
  return message || "Could not be added";
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Adds links one at a time, so never two requests at once.
 *
 * `addLink(url, link)` resolves when the game is in the library and throws when
 * it is not. `onChange(state)` hears about every step. The state's status is
 * ready, running, done, cancelled or offline; `untried` counts what was left
 * when it stopped early.
 */
export function createListImport({ links, addLink, wait = sleep, onChange = () => {} }) {
  const state = { status: "ready", total: links.length, done: 0, added: 0, current: null, failed: [], untried: 0 };
  let left = links; // what start or retry will do
  let cancelled = false;
  let stopWaiting;
  let running = null;
  const change = () => onChange({ ...state, failed: [...state.failed] });

  async function run(todo) {
    cancelled = false;
    const stopped = new Promise((resolve) => (stopWaiting = resolve));
    Object.assign(state, { status: "running", total: todo.length, done: 0, failed: [], untried: 0 });
    let unreached = 0;
    for (const link of todo) {
      if (state.done) {
        change();
        await Promise.race([wait(PAUSE), stopped]);
      }
      if (cancelled) break;
      state.current = link;
      change();
      try {
        await addLink(link.url, link);
        state.added++;
        unreached = 0;
      } catch (e) {
        console.warn("[list] could not add", link.url, e);
        state.failed.push({ link, reason: reasonFor(e) });
        unreached = isNetworkError(e) ? unreached + 1 : 0;
      }
      state.done++;
      if (unreached === OFFLINE_AFTER) break;
    }
    const rest = todo.slice(state.done);
    const isOffline = unreached === OFFLINE_AFTER;
    left = state.failed.map((f) => f.link);
    // being offline says nothing about the others, so they come along
    if (isOffline) left.push(...rest);
    Object.assign(state, {
      status: isOffline ? "offline" : cancelled && rest.length ? "cancelled" : "done",
      current: null,
      untried: rest.length,
    });
    running = null;
    change();
  }

  // while one run is going on, both give that one back
  const begin = () => (running ||= left.length ? run(left) : null) || Promise.resolve();

  return {
    state,
    start: begin,
    retry: begin,
    /** What is being downloaded is still finished, nothing after it. */
    cancel() {
      cancelled = true;
      stopWaiting?.();
    },
  };
}
