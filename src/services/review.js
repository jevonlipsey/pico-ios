import { isIos, Review } from "./native";

const COUNT = "pico_play_count";
const APP_STORE = "https://apps.apple.com/app/id6758171942?action=write-review";
let hasReturned = false;

/** After a game. */
export function countSession() {
  hasReturned = true;
  localStorage.setItem(COUNT, String(Number(localStorage.getItem(COUNT) || 0) + 1));
}

/** Asks for a rating once, after coming back from the second game. */
export function maybeAskForReview() {
  if (!isIos || !hasReturned) return;
  hasReturned = false;
  if (Number(localStorage.getItem(COUNT)) !== 2) return;
  setTimeout(() => Review.requestReview().catch((e) => console.warn("[review]", e)), 3000);
}

/*
 * The system decides whether requestReview() shows anything, at most three
 * times a year. A button has to open the page in the App Store instead.
 */
export const openReviewPage = () => window.open(APP_STORE, "_system");
