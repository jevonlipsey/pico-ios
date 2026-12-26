# Pocket8 (pico-ios)

Mobile player for PICO-8 carts. Vue 3 + Pinia + Tailwind 3 UI in a Capacitor 8 shell, running Lexaloffle's official engine (0.2.7e, asm.js) in an iframe. iOS is the target. Android is an experimental alpha and on hold. App id `com.jevon.pocket8`.

Plain JavaScript with JSDoc, no TypeScript.

## Commands

```bash
npm install
npm run dev            # browser, port 5173. vite proxies /bbs to lexaloffle.com
npm run lint
npm test               # vitest, tests/unit, under a second
npm run test:e2e       # playwright in installed Chrome, tests/e2e, about 30 s
npm run check          # all of the above plus a build
npm run sync           # build, then cap sync ios. always needed before Xcode
npx cap open ios

# compiles without signing (the scheme is Pocket8, not App)
xcodebuild -project ios/App/App.xcodeproj -scheme Pocket8 \
  -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
```

Nearly everything works in the browser: Filesystem falls back to IndexedDB. These need a device: haptics, share sheet, audio session, safe areas, `Pocket8Plugin` (clipboard pictures, sync folder), opening files from other apps, the review prompt, memory limits.

In the dev console, `openLink("pocket8://play?id=...")` acts like a deep link.

## Layout

| Path | Role |
| --- | --- |
| `public/engine/` | `pico8.js` (the engine), `frame.js` (`window.P8`, everything that touches engine internals), `index.html` (the iframe) |
| `src/engine/` | `launch.js` decides what a cart needs, `EngineSession.js` is one run of one game, `useGame.js` ties it to a view (saves, speed, lifecycle), `Rewind.js` and `useRewind.js` go back in a running game, `crt.js` is the screen effect |
| `src/cart/` | Reads and writes carts: PNG, both code compressions, P8SCII, `.p8` text. `inspect.js` finds title, author and `load()` calls. `webExport.js` finds games in web pages |
| `src/library/` | `library.js` (files and metadata), `importer.js` (files, zips, exports), `parts.js` (which carts belong together), `versions.js` (when an import replaces a cart), `names.js` |
| `src/saves/` | Save states, their file format, and the copy of `cartdata` |
| `src/sync/` | Sync through a folder. `Sync.js` is the algorithm, `folder.js` the native side |
| `src/nearby/` | Playing together: `HostRoom`, `GuestSeat`, their messages, and `transport.js` (native on iOS, `tabs.js` in the browser) |
| `src/input/` | `InputManager.js` (keyboard, gamepads and touch), `spatial.js` (what is next to the focused item), `layout.js` (touch control places), `TapMouse.js` (taps as mouse clicks), `Trackpad.js` |
| `src/services/` | Storage, BBS, games from the web (`web.js`), deep links, pickers, share, backup |
| `src/motion/` | Springs, see Motion |
| `src/composables/`, `src/components/`, `src/views/` | UI |
| `ios/App/App/*Plugin.swift` | Native plugins, registered in `MainViewController`. `Shortcuts.swift` has the actions for Shortcuts and Siri, `ShortcutLinks.swift` what they open. Links and files arrive in `SceneDelegate`, which iOS 27 requires. `NearbySession.swift` has the networking, without Capacitor |
| `ios/App/Pocket8Widget/` | The Home Screen widget with the last games. `SharedGames.swift` is in both targets, the app writes and the widget reads |
| `scripts/`, `docs/` | AltStore PAL source, how to release, how frontends start games |

## How it works

### Running a game
- The engine cannot start twice in one page, so each run gets a new iframe, and removing that frees its memory. The app itself never reloads.
- `prepareLaunch` picks one of two modes. **Embedded**: the cart and everything it loads are handed over under their file names, like a web export. **BBS**: the engine asks for carts by id, and `createFetch` answers from the library first, then the network. Carts that `load("#id")` need the second.
- `frame.js` calls a `host` object for everything that leaves the engine (requests, saves, pictures, messages). Keep knowledge of engine internals in `frame.js`.
- Changes to `pico8.js` are marked `[pocket8]`. Replacing the engine means porting those, and it breaks every save state. Do not reformat the file, and `grep` it instead of reading it (135k lines).
- `library/starters.js` has the free games offered while a library is small. Only add carts whose BBS page says CC BY-NC-SA, name the author, and pin the revision.
- `inspect.js` works out which mouse button a cart wants from the functions it really uses. A tap sends it, two fingers send the other, and the player's choice is in `pico_tap_buttons`.
- The test cart (`cart/testCart.js`) is not in the library and is never saved. Its id `pocket8_test` is no file name on purpose.

### Input
- Screens and dialogs add a layer, and only the topmost one gets events. What is held while the top changes is ignored until released, so one press never does two things.
- A screen calls `useNavigation(root, { onBack })` and marks what can be reached with `data-nav`. No indexes. `data-nav-start` is where to begin, `data-nav-list` lets left and right wrap lines.
- Use `useDialogs()` rather than `alert()` or native dialogs, they do not work with a gamepad.
- Button bits: left 1, right 2, up 4, down 8, O 16, X 32, pause 64.
- What stays on screen while the rest scrolls behind it is in a `data-nav-bar`, like the header of the library.
- Polling only runs while a gamepad is connected or a key is held.
- Transitions between screens must not use `mode="out-in"`: the new screen would miss input meanwhile.

### Rewind
`Rewind.js` copies the used heap every half second (about 23 MB, 2 ms on an iPhone 15 Plus) and hands it to `rewindWorker.js`, which keeps 30 seconds as packed differences (`rewindHistory.js`). Two buffers take turns, about 50 MB in all. Never compare or pack on the main thread, that drops frames. If copying or packing cannot keep up it turns `settings.rewind` off and says so.

What is seen while going back are pictures: `reel.js` keeps 30 per second, 8 KB each, read from the engine's own pixels (`P8.pixels`) and never from the GPU, which would wait for it. They are drawn on the engine's canvas, so the screen effect and guests see them too. The heap changes once, when it is released (`goTo`), and the tape glides to the closest moment before that. `useRewind.js` is holding, the slider and their speeds. All times are milliseconds of play, pauses do not count.

`Tape.js` says how strong the look of a tape is, and `crt.js` draws it, also when the screen effect is off (`CrtScreen.vue` is only visible while something needs it). Fast forward gets to its speed in steps, in `frame.js` (`P8.rate`).

Rewind and fast forward are shoulder buttons. `placeShoulders` in `input/layout.js` finds room for them around everything else, in the top corners if possible, so they never move another control or a layout someone made. They only take fingers that start exactly on them.

### Motion
- `style.css` has all timings: `transition: transform var(--move)` for changing place or size, `--pop` for what appears, `--press`, `--fade`, `--out` for what leaves. No other curves or durations. `.press` (with `press-wide`, `press-small`) is for everything that can be pressed.
- `motion/spring.js` is for what follows a finger or has to keep its speed. It styles elements directly, once per frame, never through Vue.
- Only `transform`, `scale`, `translate`, `opacity` and `clip-path` move. Things come from where they really are, and go back there.
- Motion never holds up input: what is pressed happens at once, and the new screen or dialog has its input layer from the first frame. A new movement starts where the last one is.
- While a game runs, nothing that is not touched moves. No blur over a running game.
- `isCalm()` and the rule at the end of `style.css` are for Reduce Motion: things then fade or are just there.
- `motion/screens.js` moves the routes in `App.vue` (push and back like iOS), `motion/flight.js` the cover between its card (`data-game`) and the game's square. A screen needs exactly one root element, without a comment beside it.

### Trackpad
"Mouse control: Trackpad" is per game (`pico_mouse_control`), only where `launch.mouse` says the cart reads the mouse. `input/Trackpad.js` holds the cursor and does taps, drags, the click buttons and the right stick (R1 and L1 click, also with Tap, which only mouse games ask `InputManager` for). `placeControls` with "on" swaps the first player's D-pad, O and X for a pad and two buttons and adds a switch back, which "off" keeps. Moves of those are in `pico_trackpad_controls`, so the normal layout never changes. Our own cursor (`MouseCursor.vue`) shows by itself only if `inspect.js` is sure that the cart draws none. Everything that interrupts a game goes through `letGoOfMouse` in `Player.vue`.

### Settings
`components/ui/SettingsPage.vue` defines all of them, for the screens at `/settings/<page>` and for `components/player/GameSettings.vue`, which shows the same pages over a paused game. A new setting goes there. What would leave the game or delete things is left out when `game` is set. A game can have its own controls and screen effect (`GAME_SETTINGS` in `stores/settings.js`): read and write these through `settings.forGame(cart)` wherever a game is on screen.

The looks of the touch buttons (`buttonSkin`): Classic is in the classes of `TouchControls.vue`, Glass and Outline in `style.css`, Pixel in `components/player/pixelArt.js`. The letter must stay the only near-white thing on O and X, the centering tests rely on it.

### Where things are on the screen
`usePlayLayout` places the picture and the touch controls. What the player moved is kept per kind of screen (`layoutName`: portrait or landscape, small or large, so a phone that folds has four), and falls back to `portrait` and `landscape`, which is all that older versions had. The picture is moved and stretched in `PictureEditor.vue`, `placePicture` keeps it on the screen. A square of the usual size stays free for it, so the controls stay where they are. Measure elements with a `ResizeObserver`, not on `resize`: when an iPhone is turned that can come before the new size.

### Files
All in `Documents`, visible in the Files app. Go through `services/storage.js`.

- `Carts/`: carts, in folders if the user likes. **A cart's id is its path below `Carts/`.**
- `library.json`: names, favorites, play counts, parts (`subCarts`). Must not be lost, so there is a `.bak`. `library_index.json`: last scan, can be deleted.
- `Saves/<cart>_auto.state`, `Saves/<cart>_manual_<n>.state`: see `stateFile.js`. Files of versions before 2.0 (plain gzip of the whole heap) still load, keep that working.
- `Saves/cartdata/`: copy of what games save themselves. The engine's own copy is in IndexedDB, which iOS may clear. The newer one wins when a game starts.
- Settings are in `localStorage`, `pico_*`.

### Importing over a cart
A different cart with the name of one that is here only replaces it if `versions.js` sees a new version of it. Otherwise it gets its own name, or a folder with the carts it loads.

Updates of BBS games are only looked for from a game's menu (`library/updates.js`). The newer revision is added next to the old one, because save states belong to the exact version. `bbsMid` in `library.json` links revisions of the oldest, numbered carts.

### Multicart games
Carts are grouped by the `load()` calls in their code, not by similar names. A part can belong to several games. Names are looked up like PICO-8 does, from the folder of the cart that was started.

### Sync
The user picks a folder in iCloud Drive (or any other provider), which needs no iCloud entitlement, so it also works when sideloaded. Files are compared with what both sides looked like last time. A missing file is only deleted if another device wrote down that it deleted it. Never infer a deletion from an empty listing: `listStrict` and the native `listFolder` throw instead.

### Playing together
Players are 0 to 7 in the code. `settings.touchPlayers`, `keyboardPlayer` and `gamepadPlayer` say who uses what on this device. With other devices, only the host runs the game: guests get its picture (30 per second, about 1 to 3 KB) and send buttons, so every cart works. Sound is not sent. Two browser tabs can play together, which is how it is tested. `NearbySession.swift` also compiles on macOS, to try the real networking with two processes. It only reaches devices nearby: playing over the internet would need a server or Game Center.

### Links
`pocket8://play?id=<bbs id>`, `pocket8://play?cart=<library id>` (with `&continue=1` from its autosave, used by the menu of the app's icon), `pocket8://play?url=<https address>`, and cart files from other apps, which the native side copies to a temporary folder first. Anyone can make such links, so `deepLinks.js` checks everything in them, and `webAddress.js` refuses addresses of this device or its network. Sites other than itch.io and the BBS are asked about first.

Pasted and dropped addresses work too. `web.js` reads the cart data from the script of a web export (never running it), from an itch.io page via its frame, from a BBS thread (a `tid` or numeric `pid` is not a cart id), or takes a cart file. The library keeps the page as `source` in `library.json`, so a link is only downloaded once. The first cart of an export starts, whatever its code suggests. `npm run dev` fetches other sites through `/__web` (`vite.config.js`).

**LiveContainer** runs apps without installing them, so iOS does not know `pocket8://` there and Safari cannot open it. `services/liveContainer.js` opens the BBS in LiveContainer's own viewer instead, which can. A page shared with Pocket8 arrives as a user activity while the app runs, as a normal link when it starts. `services/copiedLink.js` notices a copied address without reading it, which would show the system's question.

## Cautions

- iOS writes files in place, not atomically. What must not be lost goes to a temporary name first (`states.write`), or has a copy (`library.json.bak`).
- `storage.list` hides errors. Use `listStrict` if an empty list would make something get deleted or overwritten.
- Screens are `fixed` and scroll inside. A class that sets `position` on them makes the whole page scroll instead.
- PICO-8 text is only sharp in sizes that can be divided by 6, and has an empty column on its right: use `font-pico` with `text-pico*`, plus `font-pico-center` where it is centered. O and X are drawn as pixels, `centered.spec.js` measures them.
- Panels and buttons use `glass`, `glass-button` and `glass-panel`, screens use `bg-screen` (see `style.css`).
- `ios.includePlugins` in `capacitor.config.json` is an allowlist. A new plugin does nothing on iOS until it is there.
- `ios/App/CapApp-SPM/Package.swift` is generated by `cap sync`.
- `altstore.json` is served live from `main`: merging a change to it ships it. Its newest version has to match a release that exists.
- The version is in `package.json` (shown in Settings) and in `project.pbxproj` (`MARKETING_VERSION`, `CURRENT_PROJECT_VERSION`). Android has its own in `build.gradle`.
- Android: for 2.0 it was only tried briefly in an emulator (files, links, playing). The option to index folders outside the app was removed with its plugin.
- Pictures of carts carry the data in their exact pixels: never let anything re-encode them.
- The Ko-fi link in Settings only shows in the App Store of the US, others do not allow it (guideline 3.1.1). It must never unlock anything.
- The repo's code is GPL; the PICO-8 engine is Lexaloffle's and is not.
