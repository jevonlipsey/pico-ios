/** Same interface as src/services/storage.js, kept in memory. */
export function createMemoryStorage() {
  const files = new Map();
  let clock = 1000;
  const write = async (path, data) => void files.set(path, { data, mtime: ++clock });
  const read = async (path) => {
    if (!files.has(path)) throw new Error(`no such file: ${path}`);
    return files.get(path).data;
  };
  const under = (path) => [...files.keys()].filter((p) => p.startsWith(`${path}/`));
  return {
    files,
    writeBytes: (path, bytes) => write(path, Uint8Array.from(bytes)),
    readBytes: read,
    writeText: write,
    readText: read,
    async list(path) {
      const entries = new Map();
      for (const p of under(path)) {
        const [name, ...rest] = p.slice(path.length + 1).split("/");
        const file = files.get(p);
        entries.set(name, {
          name,
          isFolder: rest.length > 0,
          size: rest.length ? 0 : file.data.length,
          mtime: rest.length ? 0 : file.mtime,
        });
      }
      return [...entries.values()];
    },
    exists: async (path) => files.has(path) || under(path).length > 0,
    ensureFolder: async () => {},
    async remove(path) {
      if (!files.delete(path)) throw new Error(`no such file: ${path}`);
    },
    removeFolder: async (path) => under(path).forEach((p) => files.delete(p)),
    async rename(from, to) {
      files.set(to, { data: await read(from), mtime: files.get(from).mtime });
      files.delete(from);
    },
    uri: async (path) => `file:///${path}`,
    writeTemporary: async (name) => `file:///tmp/${name}`,
  };
}
