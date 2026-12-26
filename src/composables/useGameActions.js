import { nextTick } from "vue";
import { useRouter } from "vue-router";
import { TEST_CART } from "../cart/testCart";
import { library } from "../library/library";
import { flight } from "../motion/flight";
import { isCalm } from "../motion/spring";
import { stemOf } from "../library/names";
import { findUpdate } from "../library/updates";
import { linkTo, pageOf } from "../services/deepLinks";
import { duration, playTime } from "../services/playTime";
import { share } from "../services/share";
import { states } from "../saves/states";
import { useSettingsStore } from "../stores/settings";
import { haptics } from "../utils/haptics";
import { useDialogs } from "./useDialogs";
import { useToast } from "./useToast";

/** The heart of a new favorite comes with a beat, wherever its card has gone. */
function popHeart(id) {
  const heart = document.querySelector(`[data-game="${CSS.escape(id)}"] [data-heart]`);
  if (!isCalm()) heart?.animate([{ scale: 0 }, { scale: 1.5 }, { scale: 1 }], { duration: 420, delay: 80, fill: "backwards", easing: "ease-out" });
}

/** What can be done with a game in the library. */
export function useGameActions() {
  const router = useRouter();
  const settings = useSettingsStore();
  const { choose, confirm, prompt } = useDialogs();
  const { showToast } = useToast();

  const autosaveOf = async (id) => (await states.of(id)).find((s) => s.isAuto)?.file;

  /** @param {{ state?: string, isFlying?: boolean }} [how] isFlying if flight.js already knows from where */
  async function play(id, { state, isFlying } = {}) {
    haptics.impact();
    const { name, query } = router.currentRoute.value;
    const isPlaying = name === "player";
    // a link to the game that is running
    if (isPlaying && query.cart === id && state === undefined) return;
    const from = state ?? (settings.autoResume ? await autosaveOf(id) : undefined);
    if (!isPlaying && !isFlying) flight.from(id);
    // never two games in the history, so leaving always goes back to the library
    return router[isPlaying ? "replace" : "push"]({ name: "player", query: { cart: id, ...(from && { state: from }) } });
  }

  async function rename(game) {
    const name = await prompt({
      title: "Rename game",
      message: "Leave it empty for the original name.",
      value: game.name,
    });
    if (name === null) return;
    await library.rename(game.id, name);
    haptics.success();
  }

  async function remove(game) {
    const parts = game.parts.length ? ` and its ${game.parts.length} other carts` : "";
    const yes = await confirm({
      title: `Delete ${game.name}?`,
      message: `This deletes the cart${parts}. Your saves are kept.`,
      action: "Delete",
      danger: true,
    });
    if (!yes) return;
    try {
      await library.remove(game.id);
      settings.forgetGame(game.id);
      haptics.success();
    } catch (e) {
      console.error("[library] could not delete", game.id, e);
      showToast("This game could not be deleted");
    }
  }

  /** "Played 12 times, 1 h 20 min" */
  function played({ id, playCount }) {
    if (!playCount) return "";
    const times = playCount === 1 ? "Played once" : `Played ${playCount} times`;
    // counted since 2.1, so it may be unknown
    const time = playTime.of(id);
    return time >= 60000 ? `${times}, ${duration(time)}` : times;
  }

  /** Only when asked for: nothing looks for updates by itself. */
  async function update(game) {
    const screen = router.currentRoute.value.fullPath;
    // the player went elsewhere while the BBS answered
    const hasLeft = () => router.currentRoute.value.fullPath !== screen;
    showToast("Checking for updates...", { duration: 60000 });
    let found;
    try {
      found = await findUpdate(library, game.id);
    } catch (e) {
      console.warn("[updates] could not check", game.id, e);
      showToast("Could not check for updates. Are you online?");
      return;
    }
    if (found.status === "gone") return showToast("This game is no longer on the BBS");
    if (found.status === "current") return showToast(`${game.name} is up to date`);
    showToast("");
    if (hasLeft()) return;

    if (found.status === "here") {
      const yes = await confirm({
        title: "You already have the newer version",
        message: `${library.find(found.id).name} is in your library.`,
        action: "Play",
      });
      if (yes) await play(found.id);
      return;
    }

    const yes = await confirm({
      title: "Update available",
      message: [
        "The new version is added to your library. The current version and its save states are kept.",
        found.keepsData && "In-game progress and high scores carry over.",
      ]
        .filter(Boolean)
        .join("\n\n"),
      action: "Download",
    });
    if (!yes) return;
    const id = await library.addUpdate(game.id, found);
    haptics.success();
    showToast(`Added the new ${library.find(id).name}`);
  }

  async function openMenu(game) {
    haptics.impact("MEDIUM");
    // the menu also opens without the play time
    const [autosave] = await Promise.all([autosaveOf(game.id), playTime.load().catch(() => {})]);
    const action = await choose({
      title: game.name,
      message: [game.author && `by ${game.author}`, game.version, played(game)]
        .filter(Boolean)
        .join("\n"),
      image: game.cover,
      options: [
        { label: "Play", value: "play" },
        autosave && { label: "Continue", value: "continue", hint: "from last time" },
        { label: game.isFavorite ? "Remove from favorites" : "Add to favorites", value: "favorite" },
        { label: "Rename", value: "rename" },
        { label: "Share cart", value: "share" },
        { label: "Copy link", value: "link", hint: "for shortcuts" },
        pageOf(game) && { label: "Open game page", value: "page" },
        game.bbsId && { label: "Check updates", value: "update" },
        { label: "Delete", value: "delete", danger: true },
      ].filter(Boolean),
    });
    try {
      // an empty state means from the beginning, whatever the setting is
      if (action === "play") await play(game.id, { state: "" });
      if (action === "continue") await play(game.id, { state: autosave });
      if (action === "favorite") {
        await library.toggleFavorite(game.id);
        await nextTick();
        popHeart(game.id);
      }
      if (action === "rename") await rename(game);
      if (action === "share") await share.bytes(`${stemOf(game.id)}.p8.png`, await library.readBytes(game.id));
      if (action === "link") {
        await share.text(linkTo(game));
        showToast("Link copied");
      }
      // in the system browser, so its author gets the visit
      if (action === "page") window.open(pageOf(game), "_system");
      if (action === "update") await update(game);
      if (action === "delete") await remove(game);
    } catch (e) {
      console.error("[library] action failed", action, e);
      showToast("That did not work");
    }
  }

  /** Goes on where a game was left, whatever the setting is. */
  async function resume(id) {
    const { name, query } = router.currentRoute.value;
    if (name === "player" && query.cart === id) return;
    return play(id, { state: await autosaveOf(id) });
  }

  const playTestCart = () => play(TEST_CART, { state: "" });

  return { play, resume, playTestCart, openMenu };
}
