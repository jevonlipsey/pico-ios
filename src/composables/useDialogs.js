import { shallowReactive } from "vue";

// open dialogs, the last one is on top. drawn by components/ui/DialogHost.vue
const dialogs = shallowReactive([]);
let nextId = 1;

const open = (dialog) =>
  new Promise((resolve) => {
    const id = nextId++;
    dialogs.push({
      ...dialog,
      id,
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
