import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makePalSource, readPrivacy } from "../../scripts/pal-source.mjs";

const source = JSON.parse(readFileSync("altstore.json", "utf8"));
const release = { tag: "v2.0.0", version: "2.0.0", build: "16", notes: "New", date: "2027-01-01", privacy: { a: "b" } };
const files = [
  { path: "adp/manifest.json", size: 10 },
  { path: "adp/signature", size: 10 },
  { path: "adp/variant/one.ipa", size: 500 },
  { path: "adp/variant/two.ipa", size: 700 },
];

describe("the AltStore PAL source", () => {
  it("points to the files of the release", () => {
    const [app] = makePalSource(source, [{ buildVersion: "15" }, { buildVersion: "16" }], files, release).apps;
    const base = "https://github.com/jevonlipsey/pico-ios/releases/download/v2.0.0";
    expect(app).toMatchObject({ marketplaceID: "6758171942", bundleIdentifier: "com.jevon.pocket8" });
    expect(app.appPermissions).toEqual({ entitlements: ["com.apple.security.application-groups"], privacy: { a: "b" } });
    expect(app.versions.map((v) => v.buildVersion)).toEqual(["16", "15"]);
    expect(app.versions[0]).toMatchObject({
      downloadURL: `${base}/manifest.json`,
      size: 700,
      assetURLs: { manifest: `${base}/manifest.json`, signature: `${base}/signature`, one: `${base}/one.ipa` },
    });
  });

  it("refuses an incomplete package", () => {
    expect(() => makePalSource(source, [], files.slice(1), release)).toThrow("no manifest");
    expect(() => makePalSource(source, [], files.slice(0, 2), release)).toThrow("no .ipa");
    expect(() => makePalSource(source, [], [...files, { path: "b/one.ipa", size: 1 }], release)).toThrow("Two files");
  });

  it("knows what the app asks for", () => {
    expect(readPrivacy(readFileSync("ios/App/App/Info.plist", "utf8"))).toHaveProperty("NSLocalNetworkUsageDescription");
  });
});
