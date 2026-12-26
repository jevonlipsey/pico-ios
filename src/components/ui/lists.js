import { ref } from "vue";

/*
 * What lists and screens need to move, with the classes in style.css.
 */

/**
 * @before-leave of a TransitionGroup: what goes stays where it was, over the
 * others, which close the gap at once. The list has to be `relative`. It cannot
 * be pressed or reached anymore.
 */
export function holdPlace(el) {
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = el;
  Object.assign(el.style, {
    left: `${offsetLeft}px`,
    top: `${offsetTop}px`,
    width: `${offsetWidth}px`,
    height: `${offsetHeight}px`,
    margin: "0",
  });
  retire(el);
}

/** For what is on its way out: gone for the finger, the gamepad and VoiceOver. */
export function retire(el) {
  el.setAttribute("aria-hidden", "true");
  el.inert = true;
  for (const item of [el, ...el.querySelectorAll("[data-nav], [data-focused]")]) {
    item.removeAttribute("data-nav");
    item.removeAttribute("data-focused");
  }
}

// how deep in the settings the last screen was
let lastDepth = 0;

/**
 * True for the first moment of a screen that was gone to, so that its contents
 * come in one after another (.arrive). Not on the way back.
 */
export function useArrival(depth) {
  const arriving = ref(depth >= lastDepth);
  lastDepth = depth;
  if (arriving.value) setTimeout(() => (arriving.value = false), 700);
  return arriving;
}
