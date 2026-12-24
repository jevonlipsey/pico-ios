import { onMounted, onUnmounted } from "vue";
import { useRouter } from "vue-router";
import { App } from "@capacitor/app";
import { library } from "../library/library";
import { parseLink } from "../services/deepLinks";
import { picker } from "../services/picker";
import { useGameActions } from "./useGameActions";
import { useImport } from "./useImport";
import { useToast } from "./useToast";

const LAUNCHED = "pico_launch_url";

/** Opens games from links and files that other apps send. */
export function useIncomingLinks() {
  const router = useRouter();
  const { play, resume } = useGameActions();
  const { addFromBbs, importFiles } = useImport();
  const { showToast } = useToast();
  let last = { url: "", time: 0 };
  let listener;

  async function open(url) {
    // the system may report the same link twice when it starts the app
    if (!url || (url === last.url && Date.now() - last.time < 1000)) return;
    last = { url, time: Date.now() };

    const link = parseLink(url);
    if (!link) return;
    try {
      await router.isReady();
      await library.init();
      let id = null;
      if (link.bbsId) id = await addFromBbs(link.bbsId);
      if (link.file) [id] = await importFiles(await picker.opened(link.file));
      if (link.cart) {
        id = library.find(link.cart)?.id;
        if (!id) showToast("This game is not in your library");
      }
      if (id) await (link.resume ? resume(id) : play(id));
    } catch (e) {
      console.error("[links] could not open", url, e);
      showToast("This link could not be opened");
    }
  }

  onMounted(async () => {
    listener = await App.addListener("appUrlOpen", ({ url }) => open(url));
    const launch = await App.getLaunchUrl().catch(() => null);
    // iOS may reload the page in a running app. do not start the game again
    if (launch?.url && sessionStorage.getItem(LAUNCHED) !== launch.url) {
      sessionStorage.setItem(LAUNCHED, launch.url);
      open(launch.url);
    }
  });
  onUnmounted(() => listener?.remove());

  // for trying links in the browser
  if (import.meta.env.DEV) window.openLink = open;
}
