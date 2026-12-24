import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuestSeat } from "../../src/nearby/GuestSeat";
import { HostRoom } from "../../src/nearby/HostRoom";
import { decodePicture, encodeInfo, encodePicture, Kind } from "../../src/nearby/protocol";

function picture(colorAt) {
  const rgba = new Uint8ClampedArray(128 * 128 * 4);
  for (let i = 0; i < 128 * 128; i++) rgba.set([...colorAt(i), 255], i * 4);
  return rgba;
}

describe("pictures", () => {
  it("arrive exactly, and are small", () => {
    const drawn = picture((i) => [(i % 32) * 8, 7, (i % 5) * 50]);
    const message = encodePicture(drawn);
    expect(message.length).toBeLessThan(6000);
    expect(decodePicture(message)).toEqual(drawn);
  });

  it("are refused when damaged", () => {
    const message = encodePicture(picture(() => [1, 2, 3]));
    expect(() => decodePicture(message.slice(0, 8))).toThrow();
    expect(() => decodePicture(new Uint8Array([1, 0]))).toThrow();
  });
});

describe("a room", () => {
  let handlers, sent, pressed, changes, room, transport;
  beforeEach(async () => {
    sent = [];
    pressed = [];
    changes = [];
    transport = {
      host: vi.fn(async (name, given) => {
        handlers = given;
        return { send: (id, bytes) => sent.push([id, bytes]), close: vi.fn() };
      }),
    };
    room = new HostRoom(transport, {
      takenSeats: () => [0, 2],
      onButtons: (...args) => pressed.push(args),
      onChange: (...args) => changes.push(args),
    });
    await room.open("Celeste");
  });

  it("gives everyone a free player, and gives it back", () => {
    for (const id of ["a", "b", "a"]) handlers.onJoin(id);
    expect(changes).toEqual([["joined", 1], ["joined", 3]]);
    handlers.onMessage("a", new Uint8Array([Kind.BUTTONS, 17]));
    handlers.onLeave("a");
    expect(pressed).toEqual([[1, 17], [1, 0]]);
    handlers.onJoin("c");
    expect(changes.at(-1)).toEqual(["joined", 1]);
  });

  it("has eight players at most", () => {
    for (const id of "abcdefgh") handlers.onJoin(id);
    expect(room.guests.size).toBe(6);
    expect(new TextDecoder().decode(sent.at(-1)[1])).toContain("isFull");
  });

  it("ignores strangers, pause and nonsense", () => {
    handlers.onMessage("x", new Uint8Array([Kind.BUTTONS, 1]));
    handlers.onJoin("a");
    handlers.onMessage("a", new Uint8Array([Kind.BUTTONS, 64 | 2]));
    handlers.onMessage("a", new Uint8Array([Kind.BUTTONS]));
    handlers.onMessage("a", new Uint8Array([]));
    expect(pressed).toEqual([[1, 2]]);
  });

  it("does not send more than a slow guest can take, and goes on later", () => {
    handlers.onJoin("fast");
    handlers.onJoin("slow");
    sent.length = 0;
    const pixels = picture(() => [0, 0, 0]);
    const count = (id) => sent.filter((s) => s[0] === id).length;
    for (let i = 1; i <= 20; i++) {
      room.draw(() => pixels, i * 33);
      handlers.onMessage("fast", new Uint8Array([Kind.SEEN]));
    }
    expect([count("fast"), count("slow")]).toEqual([20, 3]);
    room.draw(() => pixels, 5000);
    expect(count("slow")).toBe(4);
  });

  it("tells guests about the game, and releases buttons when it ends", () => {
    handlers.onJoin("a");
    room.setInfo({ isPaused: true });
    expect(sent.at(-1)[1]).toEqual(encodeInfo({ game: "", isPaused: true, player: 1 }));
    room.close();
    expect(pressed).toEqual([[1, 0]]);
    expect(changes.at(-1)).toEqual(["closed"]);
  });
});

describe("a guest", () => {
  it("sends changed buttons once and survives bad messages", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const sent = [];
    let given;
    const seat = new GuestSeat(
      { join: async (host, handlers) => ((given = handlers), { send: (b) => sent.push([...b]), close() {} }) },
      { onPicture: vi.fn(), onInfo: vi.fn(), onClose: vi.fn() },
    );
    seat.setButtons(1);
    await seat.join("host");
    for (const mask of [1, 1, 64 | 16, 0]) seat.setButtons(mask);
    expect(sent).toEqual([[Kind.BUTTONS, 1], [Kind.BUTTONS, 16], [Kind.BUTTONS, 0]]);
    given.onMessage(new Uint8Array([Kind.INFO, 1, 2]));
    given.onMessage(new Uint8Array([Kind.PICTURE, 3]));
    given.onClose();
    seat.setButtons(1);
    expect(seat.handlers.onClose).toHaveBeenCalledOnce();
    expect(sent).toHaveLength(4);
  });
});
