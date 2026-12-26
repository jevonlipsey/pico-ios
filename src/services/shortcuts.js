import { library } from "../library/library";
import { linkToContinue } from "./deepLinks";
import { isIos, Pocket8 } from "./native";

const COUNT = 3;

/**
 * The games played last, for the menu of the app's icon on the home screen and
 * the widget. The widget copies the cover from the cart file itself.
 */
export const recentGames = (games) =>
  games
    .filter((game) => game.lastPlayed)
    .sort((a, b) => b.lastPlayed - a.lastPlayed)
    .slice(0, COUNT)
    .map((game) => ({
      title: game.name,
      url: linkToContinue(game),
      cart: game.cover ? game.id : null,
      changed: game.mtime,
    }));

/** Keeps both up to date. iOS remembers them while the app is closed. */
export function setUpShortcuts() {
  if (!isIos) return;
  let shown = null;
  const update = () => {
    const items = recentGames(library.games());
    const text = JSON.stringify(items);
    if (text === shown) return;
    shown = text;
    Pocket8.setShortcuts({ items }).catch((e) => console.warn("[shortcuts]", e));
  };
  library.onChange(update);
  // without a change too: after an update of the app the widget has nothing yet
  library.init().then(update, () => {});
}
