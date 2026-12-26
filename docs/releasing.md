# Releasing

1. Set the version in `package.json` and in Xcode (`MARKETING_VERSION`, `CURRENT_PROJECT_VERSION`).
2. `npm run check`, then `npm run sync`.
   Then open it once on a real device with the newest iOS. Compiling is not enough: iOS 27 stops apps at launch that do not use scenes.
3. Archive the scheme **Pocket8** in Xcode and upload it for the App Store.

## AltStore and SideStore

1. Add the IPA to a GitHub release.
2. Add the version to `altstore.json`. It is read from `main`, so merging it ships it. If the app asks for a new permission (`NS...UsageDescription` in `Info.plist`) or entitlement (`App.entitlements`), list it there too.

## AltStore PAL (EU, Japan, Brazil)

PAL only takes packages that Apple notarized, and it needs a source of its own: `altstore-pal.json`, with the app's `marketplaceID`.

Once, with the developer account:

1. Register the Developer ID with AltStore, see their [REST API](https://faq.altstore.io/developers/rest-api). The answer has a security token.
2. In App Store Connect, open Users and Access > Integrations > Marketplace, add a marketplace and enter the token. Choose Pocket8 and turn on notifications.

For every version, after Apple approved it (App Store versions are notarized with that):

1. Get the [package ID](https://developer.apple.com/help/app-store-connect/distributing-apps-in-the-european-union/get-an-alternative-distribution-package-id/) and [download the package](https://faq.altstore.io/developers/rest-api#download-adp). Do not change any file in it.
2. `npm run pal -- <folder of the package> v2.1.0`. The version comes from the package, the permissions from `altstore.json`: they have to be those of that version.
3. Add the files it lists to the GitHub release with that tag, and merge `altstore-pal.json` to `main`.

People then add `https://raw.githubusercontent.com/jevonlipsey/pico-ios/main/altstore-pal.json` in AltStore PAL.
