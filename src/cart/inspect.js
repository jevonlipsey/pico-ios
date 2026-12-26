import { readCode } from "./code";
import { decodeP8scii } from "./p8scii";
import { CartError, readCartPng } from "./rom";
import { isP8Text, parseP8Text } from "./p8text";
import { isPng } from "./png";

/** Reads any cart file. Returns { rom, version, image?, label? }. */
export function readCart(bytes) {
  if (isPng(bytes)) return readCartPng(bytes);
  if (isP8Text(bytes)) {
    try {
      return parseP8Text(new TextDecoder().decode(bytes));
    } catch (e) {
      throw new CartError(e.message, { cause: e });
    }
  }
  throw new CartError("This file isn't a PICO-8 cart.");
}

const clean = (line) =>
  line
    .replace(/^--(\[\[)?/, "")
    .replace(/^[\s~=*_\-#.]+|[\s~=*_\-#.]+$/g, "")
    .trim();

/** By convention the first two lines are "-- title" and "-- by author". */
function readCredits(code) {
  const lines = code.split("\n", 6).map((l) => l.trim()).filter(Boolean);
  if (!lines[0]?.startsWith("--")) return { title: "", author: "" };
  const title = clean(lines[0]);
  const second = lines[1]?.startsWith("--") ? clean(lines[1]) : "";
  const by = /^(?:by|author:?|\(c\))\s+(.{1,40})$/i.exec(second);
  return {
    title: title.length <= 40 ? title : "",
    author: by ? by[1].trim() : "",
  };
}

/**
 * Names of other carts this one may load: "#id" for BBS carts, anything else
 * for files. These are guesses to be checked against carts that exist.
 */
function readReferences(code) {
  const usesLoad = /\b(?:re)?load\b|\bcstore\b/.test(code);
  if (!usesLoad) return { usesLoad, refs: [], prefixes: [] };
  const refs = new Set();
  for (const [, name] of code.matchAll(/["']([#a-z0-9_\-/.]{2,64})(?=["'])/g)) {
    if (name.startsWith("#") ? /^#[a-z0-9_]+(-\d+)?$/.test(name) : /[a-z0-9]/.test(name)) {
      refs.add(name);
    }
  }
  // "level_"..n..".p8"
  const prefixes = new Set();
  for (const [, prefix] of code.matchAll(/["'](#?[a-z0-9_\-/]{2,48})["']\s*\.\./g)) {
    prefixes.add(prefix);
  }
  const important = (name) => name.startsWith("#") || name.includes(".p8");
  return {
    usesLoad,
    refs: [...refs].sort((a, b) => important(b) - important(a)).slice(0, 60),
    prefixes: [...prefixes].slice(0, 20),
  };
}

// comments, and strings, which may contain "--" or look like code
const NOT_CODE = /--\[(=*)\[[\s\S]*?(?:\]\1\]|$)|(?:--|\/\/)[^\n]*|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\[(=*)\[[\s\S]*?(?:\]\3\]|$))/g;
const STAT_34 = String.raw`\bstat\s*\(\s*34\s*\)`;
const ALWAYS_USED = /^(_init|_update|_update60|_draw)$/;

/** Is this the one-line "if (x) y" of PICO-8, which has no "end"? */
function isShorthandIf(code, from) {
  const open = /\s*\(/y;
  open.lastIndex = from;
  if (!open.test(code)) return false;
  let end = open.lastIndex;
  for (let depth = 1; depth && end < code.length; end++) {
    if (code[end] === "(") depth++;
    else if (code[end] === ")") depth--;
  }
  const rest = code.slice(end).split("\n", 1)[0].trim();
  return !!rest && !/\bthen\b|^(and\b|or\b|[=~!<>+\-*/\\%^&|.])/.test(rest);
}

/** Where the functions are, and their names. */
function readFunctions(code) {
  const functions = [];
  const open = [];
  for (const { 0: word, index } of code.matchAll(/(?<![\w.:])(function|if|do|repeat|end|until)(?!\w)/g)) {
    if (word === "end" || word === "until") {
      const block = open.pop();
      if (block) functions.push({ ...block, end: index });
    } else if (word === "function") {
      const after = /\s*([\w.:]+)\s*\(/y;
      after.lastIndex = index + word.length;
      // "name=function()" has it in front
      const before = /([\w.]+)\s*=\s*$/.exec(code.slice(Math.max(0, index - 80), index));
      const named = after.exec(code)?.[1] ?? before?.[1];
      open.push({ name: named?.split(/[.:]/).pop(), start: before ? index - before[0].length : index });
    } else if (word !== "if" || !isShorthandIf(code, index + word.length)) {
      open.push({});
    }
  }
  return functions.filter((block) => "start" in block);
}

/** Without the functions that nothing calls, for example left over ones. */
function usedCode(code) {
  const unused = readFunctions(code).filter(({ name, start, end }) => {
    if (!name || ALWAYS_USED.test(name)) return false;
    const outside = code.slice(0, start) + " " + code.slice(end);
    // another definition of the same name is no use of it
    return !new RegExp(String.raw`(?<!function\s+(?:\w+[.:])?)\b${name}\b`).test(outside);
  });
  // from the back, so the places before stay right
  unused.sort((a, b) => b.start - a.start);
  return unused.reduce((rest, { start, end }) => rest.slice(0, start) + " " + rest.slice(Math.max(start, end)), code);
}

/** stat(34) and the names it is kept in. */
function mouseSources(code) {
  const names = new Set();
  for (const [, name] of code.matchAll(new RegExp(String.raw`(\w+)\s*=\s*${STAT_34}(?!\s*[=~!<>&])`, "g"))) {
    names.add(name);
  }
  // x,y,b=stat(32),stat(33),stat(34)
  for (const [, left, right] of code.matchAll(/([\w.]+(?:\s*,\s*[\w.]+)+)\s*=(?!=)([^\n;]*)/g)) {
    const values = right.split(/,(?![^()]*\))/);
    left.split(",").forEach((name, i) => {
      if (new RegExp(`^\\s*${STAT_34}`).test(values[i] || "")) names.add(name.trim().split(".").pop());
    });
  }
  const variables = [...names].map((name) => String.raw`(?<!\w)(?:\w+\.)*${name}(?![\w.(])`);
  return `(?:${[STAT_34, ...variables].join("|")})`;
}

/**
 * Which mouse button the cart wants: "right" if it only ever asks for that one,
 * "left" if it reads the buttons at all, null if it does not. Comments and
 * functions that nobody calls do not count.
 */
function readMouse(source) {
  if (!/stat\s*\(\s*34/.test(source)) return null;
  const code = usedCode(source.replace(NOT_CODE, (all, level, string) => (string ? '""' : " ")));
  if (!new RegExp(STAT_34).test(code)) return null;
  const value = mouseSources(code);
  // 1 and 2 are the values, and also the bits
  const tests = [
    String.raw`${value}\s*(?:==|&)\s*([12])(?![\w.])`,
    String.raw`(?<![\w.])([12])\s*(?:==|&)\s*${value}`,
    String.raw`\bband\s*\(\s*${value}\s*,\s*([12])\s*\)`,
    String.raw`\bband\s*\(\s*([12])\s*,\s*${value}`,
  ];
  const asked = new Set(tests.flatMap((test) => [...code.matchAll(new RegExp(test, "g"))].map((m) => m[1])));
  return asked.has("2") && !asked.has("1") ? "right" : "left";
}

const POSITION = /\bstat\s*\(\s*3[23]\s*\)/;
const DRAWS = /(?<![\w.:])(?:spr|sspr|pset|sset|circ|circfill|oval|ovalfill|rect|rectfill|rrect|rrectfill|line|print|map|tline|mset)\s*(?=\()/g;
const KEYWORDS = /\b(?:then|do|end|else|elseif|local|return|function|if|for|while|repeat|until)\b/;

/** What is between the bracket at `from` and the one that closes it, split at its commas. */
function bracketed(code, from) {
  const parts = [];
  let depth = 0;
  let start = from + 1;
  for (let i = from; i < code.length; i++) {
    if ("([{".includes(code[i])) depth++;
    else if (")]}".includes(code[i])) depth--;
    if ((code[i] === "," && depth === 1) || !depth) {
      parts.push(code.slice(start, i));
      start = i + 1;
      if (!depth) break;
    }
  }
  return parts;
}

/** The values on the right of an "=", as far as they can be told apart. */
function valuesAt(code, from) {
  const open = /\s*\{/y;
  open.lastIndex = from;
  if (open.test(code)) return [bracketed(code, open.lastIndex - 1).join(",")];
  const line = code.slice(from, from + 300).trimStart().split(/[\n;]/, 1)[0].split(KEYWORDS, 1)[0];
  return line.split(/,(?![^([{]*[)\]}])/);
}

/**
 * True if a cart clearly draws nothing where the mouse is: it reads the
 * position, and what comes of it is in no call that draws. Names are followed
 * through assignments, arguments and returns, without looking where they are
 * from, so this errs on the side of a cursor being there.
 */
function hasNoCursor(source) {
  if (!POSITION.test(source)) return false;
  const code = usedCode(source.replace(NOT_CODE, (all, level, string) => (string ? '""' : " ")));
  if (!POSITION.test(code)) return false;

  const tainted = new Set();
  const matches = (path, name) =>
    name === path || name.startsWith(`${path}.`) || path.startsWith(`${name}.`) || (name[0] === "." && path.endsWith(name));
  const isTainted = (text) =>
    POSITION.test(text) ||
    (text.match(/[a-z_]\w*(?:\.[a-z_]\w*)*/gi) || []).some((path) => [...tainted].some((name) => matches(path, name)));
  const taint = (name) => {
    tainted.add(name);
    // a field may be read from the table by another name
    if (name.includes(".")) tainted.add(name.slice(name.lastIndexOf(".")));
  };

  const assignments = [...code.matchAll(/((?:[a-z_][\w.]*\s*,\s*)*[a-z_][\w.]*)\s*(?:[-+*/\\%^]|\.\.)?=(?!=)/gi)];
  const functions = readFunctions(code)
    .filter(({ name }) => name)
    .map((block) => {
      const params = /\(([^)]*)\)/.exec(code.slice(block.start, block.start + 200))?.[1] ?? "";
      const uses = code.matchAll(new RegExp(String.raw`(?<!function\s+(?:\w+[.:])?)\b${block.name}\s*(?=\()`, "g"));
      const args = [...uses].map((use) => bracketed(code, use.index + use[0].length));
      return { ...block, params: params.split(",").map((p) => p.trim()), args };
    });

  for (let round = 0, size = -1; size !== tainted.size && round < 8; round++) {
    size = tainted.size;
    for (const match of assignments) {
      const right = valuesAt(code, match.index + match[0].length);
      match[1].split(",").forEach((name, i) => isTainted(right[Math.min(i, right.length - 1)] || "") && taint(name.trim()));
    }
    for (const { name, start, end, params, args } of functions) {
      for (const call of args) call.forEach((arg, i) => params[i] && isTainted(arg) && taint(params[i]));
      const body = code.slice(start, end);
      if ([...body.matchAll(/\breturn\b/g)].some((r) => isTainted(valuesAt(body, r.index + 6).join(",")))) taint(name);
    }
  }

  const isDrawn = [...code.matchAll(DRAWS)].some((m) => isTainted(bracketed(code, m.index + m[0].length).join(",")));
  // "?" is short for print
  const isPrinted = [...code.matchAll(/^\s*\?([^\n]*)/gm)].some(([, args]) => isTainted(args));
  return !isDrawn && !isPrinted;
}

/** What the library wants to know about a cart. */
export function inspectCart(cart) {
  let code;
  try {
    code = decodeP8scii(readCode(cart.rom));
  } catch (e) {
    throw new CartError("This cart is damaged and can't be read.", { cause: e });
  }
  return {
    ...readCredits(code),
    ...readReferences(code),
    // carts opt in to mouse and keyboard with poke(0x5f2d, ...)
    devkit: /0x5f2d|24365/i.test(code),
    mouse: readMouse(code),
    noCursor: hasNoCursor(code),
  };
}
