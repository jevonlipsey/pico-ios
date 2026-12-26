/*
 * What lies over a game leaves without holding anything up: the component goes
 * at once, with its input layer, and a copy of how it looked fades away. The
 * copy cannot be touched or found, see overlay.css.
 */
import "./overlay.css";

const FOUND_BY = ["data-testid", "data-nav", "data-nav-start", "data-nav-step", "data-focused", "data-control", "data-button", "data-edit", "id"];

/**
 * @param {HTMLElement|null} el about to be removed or changed
 * @param {string} how classes that say how it leaves
 * @returns {HTMLElement|undefined} the copy, to style it further
 */
export function leaveBehind(el, how) {
  if (!el?.isConnected) return;
  // from where it is, also if it was still coming
  const { opacity } = getComputedStyle(el);
  const ghost = el.cloneNode(true);
  for (const node of [ghost, ...ghost.querySelectorAll("*")]) {
    for (const name of FOUND_BY) node.removeAttribute(name);
  }
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.classList.add("ghost", ...how.split(" "));
  ghost.style.setProperty("--from", opacity);
  // at the end: beside it, Vue would take it away with what it removes
  el.parentElement.append(ghost);
  ghost.scrollTop = el.scrollTop;
  const gone = () => ghost.remove();
  ghost.addEventListener("animationend", (e) => e.target === ghost && gone());
  setTimeout(gone, 600);
  return ghost;
}

/**
 * For what comes while its last copy is still leaving: takes the copy away, and
 * goes on from how visible it was.
 * @param {HTMLElement} el
 * @param {string} how a class of the copy
 */
export function takeOver(el, how) {
  for (const ghost of el.parentElement?.querySelectorAll(`:scope > .ghost.${how}`) || []) {
    el.style.setProperty("--from", getComputedStyle(ghost).opacity);
    ghost.remove();
  }
}
