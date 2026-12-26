import { isIos, Pocket8 } from "./native";

/*
 * LiveContainer runs apps without installing them, so iOS does not know our
 * pocket8:// links and Safari cannot open them ("the address is invalid").
 * Its own web page viewer can: it asks, and then starts Pocket8 with the link.
 */

const found = isIos
  ? Pocket8.environment().then(
      ({ liveContainer }) => liveContainer,
      () => false,
    )
  : Promise.resolve(false);

/** Whether this is LiveContainer. The same answer for as long as the app runs. */
export const isLiveContainer = () => found;

/** Opens a page in LiveContainer's viewer. The page is plain ASCII. */
export const viewerAddress = (page) =>
  `livecontainer://open-web-page?url=${encodeURIComponent(btoa(page))}`;
