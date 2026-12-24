import { gunzip, gzip } from "../utils/gzip";

/*
 * Save state file: "P8ST", version (1 byte), length of the header (4 bytes),
 * header as JSON, heap as gzip. Older versions wrote only the gzip.
 */
const MAGIC = [0x50, 0x38, 0x53, 0x54];
const VERSION = 1;
const START = 9;

const isNew = (bytes) => MAGIC.every((b, i) => bytes[i] === b);

export async function encodeState({ heap, ...header }) {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const packed = await gzip(heap);
  const out = new Uint8Array(START + json.length + packed.length);
  out.set(MAGIC);
  out[4] = VERSION;
  new DataView(out.buffer).setUint32(5, json.length);
  out.set(json, START);
  out.set(packed, START + json.length);
  return out;
}

/** The header without the heap, null for files of older versions. */
export function readStateHeader(bytes) {
  if (!isNew(bytes)) return null;
  if (bytes[4] > VERSION) throw new Error("This save was made by a newer version of Pocket8.");
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(5);
  return {
    ...JSON.parse(new TextDecoder().decode(bytes.subarray(START, START + length))),
    end: START + length,
  };
}

export async function decodeState(bytes) {
  const header = readStateHeader(bytes);
  if (header) {
    const { end, ...rest } = header;
    return { ...rest, heap: await gunzip(bytes.subarray(end)) };
  }
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new Error("This is not a save state.");
  return { heap: await gunzip(bytes) };
}
