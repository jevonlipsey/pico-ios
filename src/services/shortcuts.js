import { library } from "../library/library";
import { linkToContinue } from "./deepLinks";
import { isIos, Pocket8 } from "./native";

const COUNT = 3;

/** The games played last, for the menu of the app's icon on the home screen. */
export const recentGames = (games) =>
  games
    .filter((game) => game.lastPlayed)
    .sort((a, b) => b.lastPlayed - a.lastPlayed)
    .slice(0, COUNT)
    .map((game) => ({ title: game.name, url: linkToContinue(game) }));

/** Keeps that menu up to date. iOS remembers it while the app is closed. */
export function setUpShortcuts() {
  if (!isIos) return;
  let shown = null;
  library.onChange(() => {
    const items = recentGames(library.games());
    const text = JSON.stringify(items);
    if (text === shown) return;
    shown = text;
    Pocket8.setShortcuts({ items }).catch((e) => console.warn("[shortcuts]", e));
  });
}
