import { onUnmounted, ref, shallowRef } from "vue";
import { inputManager } from "../input/InputManager";
import { HostRoom } from "../nearby/HostRoom";
import { nearby } from "../nearby/transport";
import { useSettingsStore } from "../stores/settings";
import { useToast } from "./useToast";

/** Lets people nearby join the game that runs here. */
export function useHosting() {
  const settings = useSettingsStore();
  const { showToast } = useToast();
  const room = shallowRef(null);
  const guests = ref(0);
  let last = null; // the session that was drawn last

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
        if (event === "joined" && last) draw(last.canvas, last);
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

  function draw(canvas, session) {
    last = session;
    room.value?.draw(() => session.pixels);
  }

  const close = () => room.value?.close();
  onUnmounted(close);
  return { isAvailable: !!nearby, room, guests, open, close, draw };
}
