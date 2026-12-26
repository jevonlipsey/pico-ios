/*
 * Writes altstore-pal.json, the source for AltStore PAL. See docs/releasing.md.
 *
 *   npm run pal -- <folder of the ADP> <release tag, like v2.0.0>
 *
 * PAL installs an "alternative distribution package" that Apple made, instead
 * of an IPA. It is hosted as files of the GitHub release.
 */
import process from "node:process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { pathToFileURL } from "node:url";

// the app's "Apple ID" in App Store Connect
const MARKETPLACE_ID = "6758171942";
const RELEASES = "https://github.com/jevonlipsey/pico-ios/releases/download";
const OUTPUT = "altstore-pal.json";

/**
 * @param {object} source altstore.json, for the texts
 * @param {object[]} versions of the PAL source so far
 * @param {{path: string, size: number}[]} files of the package
 * @param {{tag: string, version: string, build: string, notes: string, date: string, privacy: object}} release
 */
export function makePalSource(source, versions, files, release) {
  const assetURLs = {};
  for (const { path } of files) {
    const key = basename(path, extname(path));
    // files of a release are not in folders
    if (assetURLs[key]) throw new Error(`Two files are called ${key}, a release cannot hold both.`);
    assetURLs[key] = `${RELEASES}/${release.tag}/${encodeURIComponent(basename(path))}`;
  }
  for (const key of ["manifest", "signature"]) {
    if (!assetURLs[key]) throw new Error(`This is not a complete package, it has no ${key}.`);
  }
  const apps = files.filter(({ path }) => path.endsWith(".ipa"));
  if (!apps.length) throw new Error("This is not a complete package, it has no .ipa files.");

  const { versions: _, appPermissions: permissions, ...app } = source.apps[0];
  const version = {
    version: release.version,
    buildVersion: release.build,
    date: release.date,
    localizedDescription: release.notes,
    downloadURL: assetURLs.manifest,
    assetURLs,
    size: Math.max(...apps.map(({ size }) => size)),
    minOSVersion: source.apps[0].versions[0].minOSVersion,
  };
  return {
    ...source,
    identifier: `${source.identifier}.pal`,
    apps: [
      {
        ...app,
        marketplaceID: MARKETPLACE_ID,
        versions: [version, ...versions.filter((v) => v.buildVersion !== release.build)],
        appPermissions: { entitlements: permissions?.entitlements || [], privacy: release.privacy },
      },
    ],
  };
}

/** The "UsageDescription" texts, which AltStore shows before installing. */
export const readPrivacy = (plist) =>
  Object.fromEntries(
    [...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g)].map((m) => [m[1], m[2]]),
  );

function listFiles(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => ({ path, size: statSync(path).size }));
}

function main([folder, tag]) {
  if (!folder || !tag) throw new Error("Usage: npm run pal -- <folder of the ADP> <release tag>");
  const source = JSON.parse(readFileSync("altstore.json", "utf8"));
  const old = existsSync(OUTPUT) ? JSON.parse(readFileSync(OUTPUT, "utf8")).apps[0].versions : [];
  const files = listFiles(folder);
  const manifest = files.find(({ path }) => basename(path) === "manifest.json");
  if (!manifest) throw new Error("This is not a complete package, it has no manifest.");
  // from the package, the project may be further already
  const { shortVersionString: version, bundleVersion: build } = JSON.parse(readFileSync(manifest.path, "utf8"));
  if (tag !== `v${version}`) throw new Error(`The package is version ${version}, the release is ${tag}.`);
  const result = makePalSource(source, old, files, {
    tag,
    version,
    build,
    // the same as for sideloading, if that is there already
    notes: source.apps[0].versions.find((v) => v.version === version)?.localizedDescription || `v${version}`,
    date: new Date().toISOString().slice(0, 10),
    privacy: readPrivacy(readFileSync("ios/App/App/Info.plist", "utf8")),
  });
  writeFileSync(OUTPUT, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`Wrote ${OUTPUT}. Add these files to the release ${tag}, unchanged:`);
  files.forEach(({ path }) => console.log(`  ${path}`));
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
