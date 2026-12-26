/*
 * The filled part of every slider, see input[type="range"] in style.css. CSS
 * cannot tell how far a range is, and setting its value does not say so, so
 * this looks after it for all of them.
 */
const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");

export function paintRange(el) {
  const min = Number(el.min) || 0;
  const max = el.max === "" ? 100 : Number(el.max);
  el.style.setProperty("--fill", max > min ? (Number(el.value) - min) / (max - min) : 0);
}

function adopt(el) {
  if (!Object.prototype.hasOwnProperty.call(el, "value")) {
    Object.defineProperty(el, "value", {
      configurable: true,
      get: () => value.get.call(el),
      set: (next) => {
        value.set.call(el, next);
        paintRange(el);
      },
    });
  }
  paintRange(el);
}

const RANGES = 'input[type="range"]';

/** @returns {() => void} stops it again */
export function watchRanges(root = document.body) {
  const observer = new MutationObserver((changes) => {
    for (const { type, target, addedNodes } of changes) {
      if (type === "attributes") {
        if (target.matches(RANGES)) paintRange(target);
        continue;
      }
      for (const node of addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(RANGES)) adopt(node);
        else node.querySelectorAll(RANGES).forEach(adopt);
      }
    }
  });
  observer.observe(root, { subtree: true, childList: true, attributeFilter: ["min", "max", "value"] });
  root.querySelectorAll(RANGES).forEach(adopt);
  // a finger moves it without going through the setter
  const onInput = (e) => e.target.matches?.(RANGES) && paintRange(e.target);
  document.addEventListener("input", onInput, true);
  // :active does not tell under a finger, so the held one is marked
  let held = null;
  const release = () => {
    held?.removeAttribute("data-held");
    held = null;
  };
  const onDown = (e) => {
    if (!e.target.matches?.(RANGES)) return;
    held = e.target;
    held.setAttribute("data-held", "");
  };
  // for a finger only the touch tells the end, its pointer is cancelled early
  const ends = ["mouseup", "touchend", "touchcancel"];
  document.addEventListener("pointerdown", onDown, true);
  ends.forEach((type) => document.addEventListener(type, release, true));
  return () => {
    observer.disconnect();
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("pointerdown", onDown, true);
    ends.forEach((type) => document.removeEventListener(type, release, true));
  };
}
