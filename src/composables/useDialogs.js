import { shallowReactive } from "vue";
import { inputManager } from "../input/InputManager";

// open dialogs, the last one is on top. drawn by components/ui/DialogHost.vue
const dialogs = shallowReactive([]);
let nextId = 1;

// a dialog comes from what was pressed for it
let lastPress = null;
globalThis.addEventListener?.("pointerdown", (e) => (lastPress = { x: e.clientX, y: e.clientY, at: e.timeStamp }), true);

/** @returns {{x: number, y: number} | null} */
function pressedSpot() {
  if (inputManager.device === "keyboard" || inputManager.device === "gamepad") {
    const focused = [...document.querySelectorAll("[data-focused]")].pop();
    if (!focused) return null;
    const { left, top, width, height } = focused.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  }
  // not if the question only comes long after, then it is from nowhere
  return lastPress && performance.now() - lastPress.at < 2000 ? lastPress : null;
}

const open = (dialog) =>
  new Promise((resolve) => {
    const id = nextId++;
    dialogs.push({
      ...dialog,
      id,
      from: pressedSpot(),
      close(result) {
        const index = dialogs.findIndex((d) => d.id === id);
        if (index < 0) return;
        dialogs.splice(index, 1);
        resolve(result);
      },
    });
  });

/** Closes everything like Cancel does, for example when the screen changes. */
export const dismissDialogs = () =>
  [...dialogs].reverse().forEach((dialog) => dialog.close(dialog.kind === "confirm" ? false : null));

/** Dialogs that also work with a gamepad, unlike confirm() and alert(). */
export const useDialogs = () => ({
  dialogs,

  /** Resolves to true or false. */
  confirm: (options) => open({ kind: "confirm", action: "OK", cancel: "Cancel", ...options }),

  /** Only has a button to close it. */
  alert: (options) => open({ kind: "confirm", action: "OK", ...options }),

  /** Resolves to the text, or null when cancelled. */
  prompt: (options) => open({ kind: "prompt", action: "Save", cancel: "Cancel", value: "", ...options }),

  /**
   * Resolves to the value of the chosen option, or null.
   * @param {{title: string, image?: string, options: {label, value, hint?, danger?, preview?, isChosen?}[]}} options
   *   a preview is a component
   */
  choose: (options) => open({ kind: "choose", ...options }),
});
