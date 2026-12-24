import { decodeInfo, decodePicture, Kind } from "./protocol";

/**
 * A device that plays along in a game that runs on another one.
 *
 * `transport.join(host, handlers)` resolves to { send(bytes), close() }.
 */
export class GuestSeat {
  /**
   * @param {object} handlers
   * @param {(rgba: Uint8ClampedArray) => void} handlers.onPicture
   * @param {(info: {game: string, player: number, isPaused: boolean, isFull?: boolean}) => void} handlers.onInfo
   * @param {() => void} handlers.onClose the host is gone
   */
  constructor(transport, handlers) {
    this.transport = transport;
    this.handlers = handlers;
    this.mask = 0;
  }

  async join(host) {
    this.connection = await this.transport.join(host, {
      onMessage: (message) => this.receive(message),
      onClose: () => {
        if (this.isClosed) return;
        this.isClosed = true;
        this.handlers.onClose();
      },
    });
    if (this.isClosed) this.connection.close();
  }

  receive(message) {
    if (this.isClosed) return;
    try {
      if (message[0] === Kind.PICTURE) {
        this.connection?.send(new Uint8Array([Kind.SEEN]));
        this.handlers.onPicture(decodePicture(message));
      }
      if (message[0] === Kind.INFO) this.handlers.onInfo(decodeInfo(message));
    } catch (e) {
      console.warn("[nearby] bad message", e);
    }
  }

  setButtons(mask) {
    if (mask === this.mask || !this.connection || this.isClosed) return;
    this.mask = mask;
    this.connection.send(new Uint8Array([Kind.BUTTONS, mask & 63]));
  }

  leave() {
    if (this.isClosed) return;
    this.isClosed = true;
    this.connection?.close();
  }
}
