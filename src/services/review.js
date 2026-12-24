import { isIos, Review } from "./native";

const COUNT = "pico_play_count";
const ASKED = "pico_review_asked";
const APP_STORE = "https://apps.apple.com/app/id6758171942?action=write-review";
const DAY = 24 * 60 * 60 * 1000;
// shorter visits are somebody looking around, or a game they did not like
const GOOD_SESSION = 2 * 60 * 1000;

const count = () => Number(localStorage.getItem(COUNT)) || 0;
const series = (version) => version.split(".").slice(0, 2).join(".");
let lastSession = 0;

/** After a game, with how long it was played in milliseconds. */
export function countSession(length) {
  lastSession = length;
  localStorage.setItem(COUNT, String(count() + 1));
}

/**
 * Whether this is a good moment to ask for a rating: after enjoying a game,
 * from the second one on. Again for a new version, or when the app is used a
 * lot, but not soon after the last time.
 *
 * @param {{ sessions: number, length: number, version: string, now: number,
 *   asked: { version: string, sessions: number, time: number } | null }} now
 */
export function shouldAsk({ sessions, length, version, now, asked }) {
  if (sessions < 2 || length < GOOD_SESSION) return false;
  if (!asked) return true;
  const days = (now - asked.time) / DAY;
  if (series(version) !== series(asked.version)) return days >= 30;
  return days >= 90 && sessions - asked.sessions >= 20;
}

function lastAsked() {
  try {
    return JSON.parse(localStorage.getItem(ASKED));
  } catch {
    return null;
  }
}

/** Back in the library after a game. The system decides whether it shows, at most three times a year. */
export function maybeAskForReview() {
  const length = lastSession;
  lastSession = 0;
  if (!isIos) return;
  const now = { sessions: count(), length, version: __APP_VERSION__, now: Date.now(), asked: lastAsked() };
  if (!shouldAsk(now)) return;
  localStorage.setItem(ASKED, JSON.stringify({ version: now.version, sessions: now.sessions, time: now.now }));
  setTimeout(() => Review.requestReview().catch((e) => console.warn("[review]", e)), 3000);
}

/* requestReview() may show nothing, so a button has to open the App Store. */
export const openReviewPage = () => window.open(APP_STORE, "_system");
