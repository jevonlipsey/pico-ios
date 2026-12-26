import { computed, onMounted, onUnmounted, reactive, ref, toValue } from "vue";
import { inputManager } from "../input/InputManager";
import { isPortraitLayout } from "../input/layout";
import { useSettingsStore } from "../stores/settings";

/**
 * Where the picture and the touch controls go, for a screen with a game.
 * @param {() => string} [game] its cart, which may have moved controls of its own
 * @param {() => ""|"on"|"off"} [trackpad] see placeControls
 */
export function usePlayLayout(root, game = "", trackpad = "") {
  const settings = useSettingsStore();
  const own = computed(() => settings.forGame(toValue(game)));
  const screen = reactive({ width: window.innerWidth, height: window.innerHeight });
  const device = ref(inputManager.device);
  const isPortrait = computed(() => isPortraitLayout(screen.width, screen.height));
  const orientation = computed(() => (isPortrait.value ? "portrait" : "landscape"));

  const measure = () => {
    screen.width = root.value.clientWidth;
    screen.height = root.value.clientHeight;
  };
  let stopDevice = null;
  onMounted(() => {
    stopDevice = inputManager.onDevice((name) => (device.value = name));
    window.addEventListener("resize", measure);
    measure();
  });
  onUnmounted(() => {
    stopDevice?.();
    window.removeEventListener("resize", measure);
  });

  return {
    isPortrait,
    /** Higher than wide, also where the controls are on top of the picture. */
    isTall: computed(() => screen.height > screen.width),
    /** Size of the picture, which is a square. */
    side: computed(() => Math.floor(Math.min(screen.width, screen.height))),
    /** True while a gamepad or keyboard is used. */
    hasButtons: computed(() => device.value === "gamepad" || device.value === "keyboard"),
    /**
     * Touch controls that the player moved. What a trackpad adds or moves is
     * kept apart, so the layout without one stays as it is.
     */
    moved: computed({
      get() {
        const usual = own.value.controls[orientation.value] || {};
        const mode = toValue(trackpad);
        if (!mode) return usual;
        const pad = own.value.trackpadControls[orientation.value] || {};
        if (mode === "on") return { ...usual, ...pad };
        return pad.switch ? { ...usual, switch: pad.switch } : usual;
      },
      set(value) {
        const keep = (key, places) => (own.value[key] = { ...own.value[key], [orientation.value]: places });
        const mode = toValue(trackpad);
        if (!mode) return keep("controls", value);
        const usual = own.value.controls[orientation.value] || {};
        if (mode === "on") {
          return keep("trackpadControls", Object.fromEntries(Object.entries(value).filter(([name, at]) => at !== usual[name])));
        }
        const { switch: change, ...rest } = value;
        const { switch: _, ...pad } = own.value.trackpadControls[orientation.value] || {};
        keep("trackpadControls", change ? { ...pad, switch: change } : pad);
        keep("controls", rest);
      },
    }),
    rootClass: computed(() =>
      isPortrait.value && !settings.hideControls ? "pt-[max(env(safe-area-inset-top),30px)]" : "justify-center",
    ),
    controlsClass: computed(() =>
      isPortrait.value
        ? "relative flex-1 w-full mb-[max(env(safe-area-inset-bottom),12px)]"
        : "absolute inset-y-0 left-[max(env(safe-area-inset-left),12px)] right-[max(env(safe-area-inset-right),12px)] bottom-[env(safe-area-inset-bottom)]",
    ),
  };
}
