import { ref } from "vue";
import { CartError } from "../cart/rom";
import { backup } from "../services/backup";
import { parseLink } from "../services/deepLinks";
import { isLiveContainer, viewerAddress } from "../services/liveContainer";
import { findLinks } from "../services/linkList";
import { isNative } from "../services/native";
import { picker } from "../services/picker";
import { isKnownSite } from "../services/webAddress";
import { library } from "../library/library";
import { useLibraryStore } from "../stores/library";
import { haptics } from "../utils/haptics";
import { useDialogs } from "./useDialogs";
import { useToast } from "./useToast";

const BBS_URL =
  // the last part tells the BBS to show "Play in Pocket8" buttons
  "https://www.lexaloffle.com/bbs/?cat=7#sub=2&mode=carts&orderby=featured&ios_player=pocket8";

// free games made with PICO-8, the ones at the top play in the browser
const ITCH_URL = "https://itch.io/games/free/made-with-pico-8";

export const openBbs = async () =>
  // its "Play in Pocket8" buttons only work in LiveContainer's own viewer there
  window.open((await isLiveContainer()) ? viewerAddress(BBS_URL) : BBS_URL, "_system");
const openItch = () => window.open(ITCH_URL, "_system");

/** The games of a pasted list, while the player chooses from them. */
export const pastedList = ref(null);

// text that was copied from a page also has links to other things
const parseGameLink = (text) => {
  const link = parseLink(text);
  return link?.web && !isKnownSite(link.web) ? null : link;
};

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** All the ways to get carts into the library, and telling how it went. */
export function useImport() {
  const store = useLibraryStore();
  const { alert, choose, confirm } = useDialogs();
  const { showToast } = useToast();

  /** Returns the ids of the games in these files. */
  async function importFiles(files) {
    if (!files.length) return [];
    if (files.length === 1 && backup.isBackup(files[0].bytes)) return restore(files[0].bytes);

    const { added, known, errors } = await store.add(files);
    const nameOf = (id) => library.find(id)?.name;
    if (errors.length) {
      haptics.error();
      const shown = errors.slice(0, 6).map((e) => `${e.name}\n${e.message}`);
      if (errors.length > 6) shown.push(`and ${errors.length - 6} more`);
      await alert({
        title: added.length
          ? `Added ${plural(added.length, "game")}, ${errors.length} failed`
          : "Nothing was added",
        message: shown.join("\n\n"),
      });
    } else if (added.length) {
      haptics.success();
      showToast(added.length === 1 ? `Added ${nameOf(added[0])}` : `Added ${plural(added.length, "game")}`);
    } else if (known.length) {
      showToast(known.length === 1 ? `You already have ${nameOf(known[0])}` : "You already have these games");
    }
    return [...added, ...known];
  }

  async function restore(bytes) {
    const yes = await confirm({
      title: "Restore this backup?",
      message: "Its carts and saves are added to your library. Newer saves are kept.",
      action: "Restore",
    });
    if (!yes) return [];
    const { carts, saves } = await backup.restore(bytes);
    store.rescan();
    showToast(`Restored ${plural(carts, "cart")} and ${plural(saves, "save")}`);
    return [];
  }

  /** Downloads a cart if needed. Returns its id, or null after an error. */
  async function addFromBbs(bbsId, known) {
    showToast("Getting cart...", { duration: 20000 });
    try {
      const id = await library.addFromBbs(bbsId, known);
      showToast(library.find(id).name);
      return id;
    } catch (e) {
      console.error("[import] download failed", bbsId, e);
      haptics.error();
      showToast(/no such cart|404/.test(e.message) ? "This cart does not exist" : "The cart could not be downloaded");
      return null;
    }
  }

  /** Gets the game of a web page if needed. Returns its id, or null after an error. */
  async function addFromWeb(address) {
    showToast("Getting game...", { duration: 60000 });
    try {
      const id = await library.addFromWeb(address);
      showToast(library.find(id).name);
      return id;
    } catch (e) {
      console.error("[import] could not get", address, e);
      haptics.error();
      if (e instanceof CartError) {
        showToast("");
        await alert({ title: "This game could not be added", message: e.message });
      } else {
        showToast("The game could not be downloaded");
      }
      return null;
    }
  }

  /** What parseLink found: a BBS cart or a web page. */
  const addFromLink = (link) => (link.bbsId ? addFromBbs(link.bbsId) : addFromWeb(link.web));

  /** Text that was pasted or dropped. */
  async function addFromText(found) {
    const text = found?.trim() || "";
    if (!text.startsWith("pico-8 cartridge")) {
      const links = findLinks(text, parseGameLink);
      if (links.length > 1) {
        pastedList.value = links;
        return;
      }
    }
    const link = parseLink(text);
    if (link?.bbsId || link?.web) return addFromLink(link);
    // "#snekburd", the way PICO-8 players write it
    if (/^#[a-z0-9_]+(-\d+)?$/i.test(text)) return addFromBbs(text.slice(1));
    if (text.startsWith("pico-8 cartridge")) {
      return importFiles([{ name: "pasted.p8", bytes: new TextEncoder().encode(text) }]);
    }
    showToast("Copy a cart picture or a link to a game first");
  }

  /**
   * Files and text that were dropped or pasted together. A link to a BBS cart
   * next to its picture knows the real name, title and author.
   */
  async function receive(files, text = "") {
    const link = parseLink(text.trim());
    if (link?.bbsId && (await addFromBbs(link.bbsId))) return;
    if (files.length) return importFiles(files);
    // a failed download was reported already
    if (!link?.bbsId && text.trim()) await addFromText(text);
  }

  async function paste() {
    let found = {};
    try {
      found = await picker.clipboard();
    } catch (e) {
      console.warn("[import] clipboard", e);
    }
    if (found.files) return importFiles(found.files);
    return addFromText(found.text);
  }

  async function openImportMenu() {
    const action = await choose({
      title: "Add games",
      options: [
        { label: "From files", value: "files", hint: ".p8.png, .p8, .zip" },
        isNative && { label: "From photos", value: "photos" },
        { label: "Paste", value: "paste", hint: "cart, link or list of links" },
        { label: "Browse the BBS", value: "bbs" },
        { label: "Browse itch.io", value: "itch" },
      ].filter(Boolean),
    });
    try {
      if (action === "files") await importFiles(await picker.files());
      if (action === "photos") await importFiles(await picker.photos());
      if (action === "paste") await paste();
      if (action === "bbs") await openBbs();
      if (action === "itch") openItch();
    } catch (e) {
      console.error("[import] failed", e);
      showToast("These files could not be read");
    }
  }

  return { importFiles, addFromBbs, addFromLink, receive, paste, openImportMenu };
}
