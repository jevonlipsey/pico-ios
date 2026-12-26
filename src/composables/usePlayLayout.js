import { computed, onMounted, onUnmounted, reactive, ref, toValue, watch } from "vue";
import { inputManager } from "../input/InputManager";
import { isPortraitLayout, layoutFor, layoutName, placePicture } from "../input/layout";
import { useSettingsStore } from "../stores/settings";

/**
 * Where the picture and the touch controls go, for a screen with a game.
 * @param {import("vue").Ref<HTMLElement>} root
 * @param {() => string} [game] its cart, which may have moved controls of its own
 * @param {() => ""|"on"|"off"} [trackpad] see placeControls
 */
export function usePlayLayout(root, game = "", trackpad = "") {
  const settings = useSettingsStore();
  const own = computed(() => settings.forGame(toValue(game)));
  const screen = reactive({ width: window.innerWidth, height: window.innerHeight, top: 0 });
  const device = ref(inputManager.device);
  const isPortrait = computed(() => isPortraitLayout(screen.width, screen.height));
  const isTall = computed(() => screen.height > screen.width);
  const layout = computed(() => layoutName(screen.width, screen.height));

  /*
   * The element itself is watched, not the window: when an iPhone is turned,
   * `resize` can come while the page still has its old size, and nothing
   * follows once it has the new one. The picture was too large then, and what
   * the player moved was kept for the wrong way up.
   */
  const measure = () => {
    if (!root.value) return;
    screen.width = root.value.clientWidth;
    screen.height = root.value.clientHeight;
    screen.top = parseFloat(getComputedStyle(root.value).paddingTop) || 0;
  };
  let stopDevice = null;
  let observer = null;
  onMounted(() => {
    stopDevice = inputManager.onDevice((name) => (device.value = name));
    observer = new ResizeObserver(measure);
    observer.observe(root.value, { box: "border-box" });
    window.addEventListener("resize", measure);
    measure();
  });
  onUnmounted(() => {
    stopDevice?.();
    observer?.disconnect();
    window.removeEventListener("resize", measure);
  });

  const side = computed(() => Math.floor(Math.min(screen.width, screen.height)));
  const rootClass = computed(() =>
    isPortrait.value && !settings.hideControls ? "pt-[max(env(safe-area-inset-top),30px)]" : "justify-center",
  );
  watch(rootClass, measure, { flush: "post" });

  /** The square the picture is in by itself. */
  const home = computed(() => ({
    x: screen.width / 2,
    y: rootClass.value === "justify-center" ? screen.height / 2 : screen.top + side.value / 2,
    side: side.value,
  }));
  const keep = (key, value) => (own.value[key] = { ...own.value[key], [layout.value]: value });
  const pictureChoice = computed(() => layoutFor(own.value.picture, layout.value));

  /** Where the picture is on the screen, by its middle, in pixels. */
  const picture = computed({
    get: () => placePicture(screen, home.value, pictureChoice.value),
    set({ x, y, width, height }) {
      keep("picture", {
        ...pictureChoice.value,
        x: (x - home.value.x) / screen.width,
        y: (y - home.value.y) / screen.height,
        width: width / side.value,
        height: height / side.value,
      });
    },
  });

  return {
    isPortrait,
    /** Changes when another arrangement of the player is used. */
    layout,
    /** Higher than wide, also where the controls are on top of the picture. */
    isTall,
    screen,
    /** Size of the square that is kept free for the picture. */
    side,
    home,
    picture,
    /** Within that square. */
    pictureStyle: computed(() => {
      const { x, y, width, height } = picture.value;
      const corner = { x: home.value.x - side.value / 2, y: home.value.y - side.value / 2 };
      return {
        width: `${width}px`,
        height: `${height}px`,
        left: `${Math.round(x - width / 2 - corner.x)}px`,
        top: `${Math.round(y - height / 2 - corner.y)}px`,
      };
    }),
    /** If its width and height can be changed apart from each other. */
    isStretchable: computed({
      get: () => !!pictureChoice.value.free,
      set: (free) => keep("picture", { ...pictureChoice.value, free }),
    }),
    resetPicture: () => keep("picture", {}),
    /** True while a gamepad or keyboard is used. */
    hasButtons: computed(() => device.value === "gamepad" || device.value === "keyboard"),
    /**
     * Touch controls that the player moved. What a trackpad adds or moves is
     * kept apart, so the layout without one stays as it is.
     */
    moved: computed({
      get() {
        const usual = layoutFor(own.value.controls, layout.value);
        const mode = toValue(trackpad);
        if (!mode) return usual;
        const pad = layoutFor(own.value.trackpadControls, layout.value);
        if (mode === "on") return { ...usual, ...pad };
        return pad.switch ? { ...usual, switch: pad.switch } : usual;
      },
      set(value) {
        const mode = toValue(trackpad);
        if (!mode) return keep("controls", value);
        const usual = layoutFor(own.value.controls, layout.value);
        if (mode === "on") {
          return keep("trackpadControls", Object.fromEntries(Object.entries(value).filter(([name, at]) => at !== usual[name])));
        }
        const { switch: change, ...rest } = value;
        const { switch: _, ...pad } = layoutFor(own.value.trackpadControls, layout.value);
        keep("trackpadControls", change ? { ...pad, switch: change } : pad);
        keep("controls", rest);
      },
    }),
    rootClass,
    controlsClass: computed(() =>
      isPortrait.value
        ? "relative flex-1 w-full mb-[max(env(safe-area-inset-bottom),12px)]"
        : "absolute inset-y-0 left-[max(env(safe-area-inset-left),12px)] right-[max(env(safe-area-inset-right),12px)] bottom-[env(safe-area-inset-bottom)]",
    ),
  };
}
