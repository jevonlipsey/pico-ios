import { onActivated, onDeactivated, onMounted, onUnmounted, unref } from "vue";
import { ImpactStyle } from "@capacitor/haptics";
import { inputManager } from "../input/InputManager";
import { nextIn } from "../input/spatial";
import { haptics } from "../utils/haptics";

/** Clicks at once, and shows it like a finger would, see .press in style.css. */
function press(el) {
  el.setAttribute("data-pressed", "");
  setTimeout(() => el.removeAttribute("data-pressed"), 90);
  el.click();
}

/*
 * Gamepad and keyboard control for a screen or dialog.
 *
 * Everything inside `root` with a data-nav attribute can be reached, and
 * confirm clicks it. No bookkeeping of indexes needed: the next one is found
 * by where things are on screen.
 *
 * - data-nav-start: where to begin, if it is on screen. "always" also if not,
 *   like in a dialog that is still sliding in
 * - data-nav-bar on a parent: it stays on screen while the rest scrolls behind
 *   it, so what is there only counts where the rest ends
 * - data-nav-list on a parent: left and right continue on the next line
 *
 * The highlight is in style.css, and hidden while touch is used.
 *
 * @param {import("vue").Ref<HTMLElement>} root
 * @param {{ onBack?: Function, on?: Record<string, (el: HTMLElement|null) => void> }} handlers
 */
export function useNavigation(root, { onBack, on = {} } = {}) {
  let current = null;
  let lastRect = null;
  let removeLayer = null;

  const all = () =>
    [...(unref(root)?.querySelectorAll("[data-nav]") || [])].filter(
      (el) => !el.disabled && el.getClientRects().length,
    );

  function focus(el, { scroll = true } = {}) {
    current?.removeAttribute("data-focused");
    current = el || null;
    if (!el) return;
    // enter would also press what was clicked last, maybe below a dialog
    const { activeElement } = document;
    if (activeElement !== el && activeElement?.matches("button, a")) activeElement.blur();
    el.setAttribute("data-focused", "");
    lastRect = el.getBoundingClientRect();
    if (scroll) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const barOf = (el) => el.closest("[data-nav-bar]");
  const isOnScreen = (el) => {
    const { top, bottom } = el.getBoundingClientRect();
    const bar = !barOf(el) && unref(root)?.querySelector("[data-nav-bar]");
    return bottom > (bar ? bar.getBoundingClientRect().bottom : 0) && top < window.innerHeight;
  };

  function first() {
    const items = all();
    return (
      items.find((el) => el.dataset.navStart === "always") ||
      items.find((el) => el.hasAttribute("data-nav-start") && isOnScreen(el)) ||
      items.find((el) => !barOf(el) && isOnScreen(el)) ||
      items.find(isOnScreen) ||
      items[0]
    );
  }

  function move(direction) {
    const items = all();
    if (!items.length) return;
    if (current && !items.includes(current)) {
      // it is gone, for example deleted. take what is there now
      const rects = items.map((el) => el.getBoundingClientRect());
      const distance = (r) => Math.hypot(r.left - lastRect.left, r.top - lastRect.top);
      const nearest = rects.reduce((best, r, i) => (distance(r) < distance(rects[best]) ? i : best), 0);
      return focus(items[nearest]);
    }
    if (!current) return focus(first());

    const others = items.filter((el) => el !== current);
    const nextOf = (some) => {
      const rects = some.map((el) => el.getBoundingClientRect());
      return some[nextIn(current.getBoundingClientRect(), rects, direction)];
    };
    // from a bar to what is seen of the rest, and there only when nothing is left
    const near = barOf(current)
      ? others.filter((el) => barOf(el) || isOnScreen(el))
      : others.filter((el) => !barOf(el));
    let next = nextOf(near) || nextOf(others);
    if (!next && (direction === "nav-left" || direction === "nav-right")) {
      const list = current.closest("[data-nav-list]");
      if (list) {
        const inList = items.filter((el) => list.contains(el));
        next = inList[inList.indexOf(current) + (direction === "nav-right" ? 1 : -1)];
      }
    }
    if (!next) return;
    focus(next);
    haptics.impact(ImpactStyle.Light);
  }

  function handle(event) {
    if (event.startsWith("nav-")) {
      // sliders and the like change with left and right
      const step = current?.dataset.navStep !== undefined && /left|right/.test(event);
      if (step) {
        current.dispatchEvent(
          new CustomEvent("nav-step", { detail: event === "nav-right" ? 1 : -1 }),
        );
      } else move(event);
    } else if (event === "confirm") {
      if (current?.isConnected) press(current);
      else focus(first());
    } else if (event === "back" && onBack) {
      onBack();
    } else {
      on[event]?.(current?.isConnected ? current : null);
    }
  }

  const enter = () => {
    if (removeLayer) return;
    removeLayer = inputManager.addLayer(handle);
    if (inputManager.device !== "touch" && !current?.isConnected) focus(first(), { scroll: false });
  };
  const leave = () => {
    removeLayer?.();
    removeLayer = null;
  };
  onMounted(enter);
  onActivated(enter);
  onDeactivated(leave);
  onUnmounted(leave);

  return { focus, first };
}
