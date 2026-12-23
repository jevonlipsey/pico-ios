import { onUnmounted, ref, shallowRef } from "vue";
import { inputManager } from "../input/InputManager";
import { HostRoom } from "../nearby/HostRoom";
import { SIZE } from "../nearby/protocol";
import { nearby } from "../nearby/transport";
import { useSettingsStore } from "../stores/settings";
import { useToast } from "./useToast";

/** Lets people nearby join the game that runs here. */
export function useHosting() {
  const settings = useSettingsStore();
  const { showToast } = useToast();
  const room = shallowRef(null);
  const guests = ref(0);
  let context = null;
  let picture = null;

  // players who are at this device already
  function takenSeats() {
    const pads = inputManager.gamepads().map((_, i) => i + settings.gamepadPlayer);
    return [0, settings.keyboardPlayer, ...pads, ...(settings.hideControls ? [] : settings.touchPlayers)];
  }

  async function open(name) {
    const mine = new HostRoom(nearby, {
      takenSeats,
      onButtons: (player, mask) => inputManager.setRemote(player, mask),
      onChange(event, player) {
        guests.value = mine.guests.size;
        if (event === "closed") room.value = null;
        else showToast(`Player ${player + 1} ${event}`);
        // the game may be paused, so there is no next frame to wait for
        if (event === "joined" && picture) draw(picture);
      },
    });
    mine.setInfo({ game: name });
    room.value = mine;
    try {
      await mine.open(name);
      showToast("Others nearby can join now, in their settings");
    } catch (e) {
      console.error("[nearby] could not host", e);
      mine.close();
      showToast("Playing together is not possible right now");
    }
  }

  function draw(canvas) {
    picture = canvas;
    room.value?.draw(() => {
      context ??= Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE }).getContext("2d", {
        willReadFrequently: true,
      });
      context.imageSmoothingEnabled = false;
      context.drawImage(canvas, 0, 0, SIZE, SIZE);
      return context.getImageData(0, 0, SIZE, SIZE).data;
    });
  }

  const close = () => room.value?.close();
  onUnmounted(close);
  return { isAvailable: !!nearby, room, guests, open, close, draw };
}
