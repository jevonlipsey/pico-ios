import { encodeInfo, encodePicture, Kind } from "./protocol";

const FRAME = 1000 / 30;
// pictures on their way to a guest. more would only make a slow one lag
const MAX_WAITING = 3;

/**
 * The device that runs the game. Gives every guest a player.
 *
 * `transport.host(name, handlers)` resolves to { send(id, bytes), close() }.
 */
export class HostRoom {
  /**
   * @param {object} options
   * @param {() => number[]} options.takenSeats players on this device
   * @param {(player: number, mask: number) => void} options.onButtons
   * @param {(event: "joined"|"left"|"closed", player?: number) => void} options.onChange
   */
  constructor(transport, { takenSeats, onButtons, onChange }) {
    Object.assign(this, { transport, takenSeats, onButtons, onChange });
    this.guests = new Map(); // id -> { player, waiting }
    this.info = { game: "", isPaused: false };
    this.lastFrame = 0;
  }

  /** @param {string} name what guests see when they search */
  async open(name) {
    this.connection = await this.transport.host(name, {
      onJoin: (id) => this.join(id),
      onLeave: (id) => this.leave(id),
      onMessage: (id, message) => this.receive(id, message),
    });
    if (this.isClosed) this.connection.close();
  }

  join(id) {
    if (this.isClosed || this.guests.has(id)) return;
    const taken = new Set([...this.takenSeats(), ...[...this.guests.values()].map((g) => g.player)]);
    const player = [1, 2, 3, 4, 5, 6, 7].find((seat) => !taken.has(seat));
    if (player === undefined) {
      this.connection?.send(id, encodeInfo({ isFull: true }));
      return;
    }
    this.guests.set(id, { player, waiting: 0 });
    this.tell(id);
    this.onChange("joined", player);
  }

  leave(id) {
    const guest = this.guests.get(id);
    if (!guest) return;
    this.guests.delete(id);
    this.onButtons(guest.player, 0);
    this.onChange("left", guest.player);
  }

  receive(id, message) {
    const guest = this.guests.get(id);
    if (!guest) return;
    if (message[0] === Kind.SEEN) guest.waiting = Math.max(0, guest.waiting - 1);
    // guests cannot open the cart's pause menu
    if (message[0] === Kind.BUTTONS && message.length === 2) this.onButtons(guest.player, message[1] & 63);
  }

  /** What guests should know: the name of the game, and if it is paused. */
  setInfo(info) {
    this.info = { ...this.info, ...info };
    for (const id of this.guests.keys()) this.tell(id);
  }

  tell(id) {
    this.connection?.send(id, encodeInfo({ ...this.info, player: this.guests.get(id).player }));
  }

  /** Call after every frame. `readPixels` returns 128 x 128 RGBA pixels. */
  draw(readPixels, time = performance.now()) {
    // a bit less than a frame, because the clock is not exact
    if (!this.guests.size || time - this.lastFrame < FRAME - 4) return;
    const ready = [...this.guests].filter(
      // an answer may get lost when a guest is just joining
      ([, guest]) => guest.waiting < MAX_WAITING || time - guest.sentAt > 1000,
    );
    if (!ready.length) return;
    this.lastFrame = time;
    const picture = encodePicture(readPixels());
    for (const [id, guest] of ready) {
      guest.waiting = Math.min(guest.waiting + 1, MAX_WAITING);
      guest.sentAt = time;
      this.connection.send(id, picture);
    }
  }

  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    for (const id of [...this.guests.keys()]) this.leave(id);
    this.connection?.close();
    this.onChange("closed");
  }
}
