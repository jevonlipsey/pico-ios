# Starting games from other apps

## Android frontends

Pocket8 plays a cart that another app opens with it: action `android.intent.action.VIEW`, a `content://` URI as data, activity `com.jevon.pocket8/.MainActivity`. The cart is added to the library and starts.

For **ES-DE**, copy the two files in [es-de](es-de) to the folder `custom_systems` in your ES-DE folder, and put your carts in `ROMs/pico8`. If you have files there already, add the `<system>` and `<emulator>` parts to them. This replaces ES-DE's own PICO-8 entry, so other emulators for it have to be added as further `<command>` lines.

To try it without a frontend:

```bash
adb shell am start -n com.jevon.pocket8/.MainActivity -a android.intent.action.VIEW \
  -d content://media/external/images/media/<id> --grant-read-uri-permission
```

## Links, iOS and Android

- `pocket8://play?id=celeste_classic_2-5` plays a cart from the BBS, and downloads it if needed.
- `pocket8://play?cart=my_game.p8.png` plays a cart from the library.
- `pocket8://play?url=https%3A%2F%2Fwombart.itch.io%2Fleague-of-pico` plays the game of a web page. The address has to be https and encoded. It can be
  - an itch.io page, or any other page with a PICO-8 game that plays in the browser,
  - a thread or post of the BBS,
  - a `.p8.png`, `.p8`, `.zip` or exported `.js` file, also the page of such a file on GitHub.

  The game is downloaded once and kept. For sites other than itch.io and the BBS, Pocket8 asks before it gets anything.

**Copy link** in the menu of a game gives you its link, for example for a Home Screen shortcut.

The same addresses work without `pocket8://` when you copy them and use **Paste** under Add games, or drop them on the library.

## A bookmark that opens the current page

In Safari, bookmark any page, then edit the bookmark: name it "Play in Pocket8" and replace its address with

```
javascript:location='pocket8://play?url='+encodeURIComponent(location.href)
```

Choosing the bookmark on a game's page opens it in Pocket8.

## Inside LiveContainer

iOS does not know `pocket8://` for apps that run in LiveContainer, so a play button in Safari says that the address is invalid. No app can change that, but these work from Pocket8 2.0.1:

- **Browse the BBS** under Add games opens the site in LiveContainer's own viewer. Its play buttons ask, then start the game in Pocket8.
- In Safari, share the page and choose LiveContainer, then Pocket8.
- Copy the link of the page and open Pocket8, which offers to play it.
- The bookmark from above, with this address instead:

```
javascript:location='livecontainer://open-url?url='+encodeURIComponent(btoa('pocket8://play?url='+encodeURIComponent(location.href)))
```

Installed the normal way, from the App Store, AltStore or SideStore, the play buttons work in Safari.
