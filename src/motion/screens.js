/*
 * How one screen gives way to the next, as hooks of a <Transition> in App.vue.
 * Deeper pages push in from the right and the one before moves a little and
 * dims, going back does the reverse, like iOS. Between the library and a game
 * the screens only fade and the cover flies, see flight.js.
 *
 * Every movement starts from where the screen is, so it can turn around.
 */
import { flight } from "./flight";
import { isCalm } from "./spring";

const MOVE = { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
const FADE = { duration: 180, easing: "ease-out" };

/** How far from the library. */
function depthOf({ name, params }) {
  if (name === "library") return 0;
  if (name !== "settings") return name === "player" ? 1 : 4;
  if (!params.page) return 1;
  return ["input", "saves"].includes(params.page) ? 3 : 2;
}

const PUSHED = { transform: "translateX(100%)", opacity: 1 };
const COVERED = { transform: "translateX(-25%)", opacity: 0.4 };
const AWAY = { transform: "scale(0.93)", opacity: 0 };
const HERE = { transform: "translateX(0%)", opacity: 1 };
// only a fade
const SEEN = { from: { opacity: 0 }, to: { opacity: 1 } };

function move(el, from, to, timing, done) {
  const running = el.getAnimations();
  if (running.length) {
    const style = getComputedStyle(el);
    from = Object.fromEntries(Object.keys(to).map((key) => [key, style[key]]));
    running.forEach((a) => a.cancel());
  }
  const animation = el.animate([from, to], { ...timing, fill: "both" });
  animation.finished.then(
    () => {
      done();
      // a screen that is kept alive comes back as it was before
      animation.cancel();
      el.style.zIndex = "";
    },
    () => {},
  );
}

/** @param {() => { from: object, to: object }} change the routes of the last one */
export function screenTransition(change) {
  const kind = () => {
    const { from, to } = change();
    if (to.name === "player") return "open";
    if (from.name === "player") return "close";
    return depthOf(to) < depthOf(from) ? "back" : "forward";
  };
  // what was leaving comes back
  const reset = (el) => {
    el.inert = false;
    el.removeAttribute("aria-hidden");
    el.style.pointerEvents = "";
  };
  return {
    onBeforeEnter: reset,
    onEnter(el, done) {
      const how = kind();
      el.style.zIndex = how === "back" || how === "close" ? "0" : "2";
      if (how === "close") {
        // after the library has scrolled back to where it was
        queueMicrotask(() => {
          if (change().to.name === "library") flight.home(el);
          else flight.drop();
          if (isCalm()) move(el, SEEN.from, SEEN.to, FADE, done);
          else move(el, { ...AWAY, opacity: 0.3 }, HERE, MOVE, done);
        });
        return;
      }
      if (isCalm() || how === "open") move(el, SEEN.from, SEEN.to, { ...FADE, duration: 220 }, done);
      else move(el, how === "back" ? COVERED : PUSHED, HERE, MOVE, done);
    },
    onLeave(el, done) {
      const how = kind();
      // still on screen for a moment, but the new screen is the one that counts
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
      el.style.pointerEvents = "none";
      el.style.zIndex = how === "back" || how === "close" ? "2" : "0";
      if (isCalm() || how === "close") move(el, SEEN.to, SEEN.from, FADE, done);
      else if (how === "open") move(el, HERE, AWAY, { ...MOVE, duration: 320 }, done);
      else move(el, HERE, how === "back" ? PUSHED : COVERED, MOVE, done);
    },
  };
}
