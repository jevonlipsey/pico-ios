import { Pocket8 } from "../services/native";
import { fromBase64, toBase64 } from "../utils/bytes";

const TIMEOUT = 60000;

// files of iCloud Drive are downloaded when they are read, which can take
// forever without a connection
const limited = (work) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("The folder does not answer.")), TIMEOUT);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
};

/** The folder the user chose, see ios/App/App/Pocket8Plugin.swift. */
export const sharedFolder = {
  /** Name of the folder, or null. */
  name: async () => (await Pocket8.folder()).name ?? null,
  pick: async () => (await Pocket8.pickFolder()).name ?? null,
  forget: () => Pocket8.forgetFolder(),

  list: async (path) => (await limited(Pocket8.listFolder({ path }))).files,
  readBytes: async (path) => fromBase64((await limited(Pocket8.readFile({ path }))).data),
  writeBytes: (path, bytes) => limited(Pocket8.writeFile({ path, data: toBase64(bytes) })),
  remove: (path) => limited(Pocket8.deleteFile({ path })),
};
