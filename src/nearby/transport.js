import { isIos, isNative, Nearby } from "../services/native";
import { fromBase64, toBase64 } from "../utils/bytes";
import { createTabs } from "./tabs";

/*
 * Finds devices and carries messages. On iOS over Wi-Fi or Bluetooth, see
 * ios/App/App/NearbyPlugin.swift. In the browser between tabs, for trying it.
 *
 * - host(name, { onJoin(id), onLeave(id), onMessage(id, bytes), onClose() })
 *     -> { send(id, bytes), close() }
 * - browse(onFound([{ id, name }])) -> { close() }
 * - join(id, { onMessage(bytes), onClose() }) -> { send(bytes), close() }
 */
async function listen(handlers) {
  const listeners = await Promise.all(
    Object.entries(handlers).map(([event, handler]) => Nearby.addListener(event, handler)),
  );
  return () => listeners.forEach((listener) => listener.remove());
}
const quietly = (work) => work.catch((e) => console.warn("[nearby]", e));

const devices = {
  async host(name, { onJoin, onLeave, onMessage }) {
    const stopListening = await listen({
      joined: ({ id }) => onJoin(id),
      left: ({ id }) => onLeave(id),
      message: ({ id, data }) => onMessage(id, fromBase64(data)),
    });
    try {
      await Nearby.host({ name });
    } catch (e) {
      stopListening();
      throw e;
    }
    return {
      send: (id, bytes) => quietly(Nearby.send({ id, data: toBase64(bytes) })),
      close() {
        stopListening();
        quietly(Nearby.stop());
      },
    };
  },

  async browse(onFound) {
    const stopListening = await listen({ found: ({ hosts }) => onFound(hosts) });
    try {
      await Nearby.browse();
    } catch (e) {
      stopListening();
      throw e;
    }
    return { close: () => (stopListening(), quietly(Nearby.stopBrowsing())) };
  },

  async join(id, { onMessage, onClose }) {
    let isJoined = false;
    let isOver = false;
    const stopListening = await listen({
      left: () => {
        if (isJoined && !isOver) onClose();
        isOver = true;
      },
      message: ({ data }) => onMessage(fromBase64(data)),
    });
    try {
      await Nearby.join({ id });
      isJoined = true;
    } catch (e) {
      stopListening();
      throw e;
    }
    return {
      send: (bytes) => quietly(Nearby.send({ id, data: toBase64(bytes) })),
      close() {
        isOver = true;
        stopListening();
        quietly(Nearby.stop());
      },
    };
  },
};

export const nearby = isIos ? devices : isNative ? null : createTabs();
