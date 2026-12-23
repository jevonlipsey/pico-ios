import { gunzip as slowGunzip, gzip as slowGzip } from "fflate";

const pipe = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

const promised = (work, bytes, options) =>
  new Promise((resolve, reject) =>
    work(bytes, options, (error, data) => (error ? reject(error) : resolve(data))),
  );

// iOS has these streams since 16.4
export const gzip = (bytes) =>
  typeof CompressionStream === "undefined"
    ? promised(slowGzip, bytes, { level: 3 })
    : pipe(bytes, new CompressionStream("gzip"));

export const gunzip = (bytes) =>
  typeof DecompressionStream === "undefined"
    ? promised(slowGunzip, bytes, {})
    : pipe(bytes, new DecompressionStream("gzip"));
