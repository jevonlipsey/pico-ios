<div align="center">

  <img src="assets/icon.png" alt="App Icon" width="120" />

  <h2>Pocket8 • The native PICO-8 Companion for iOS.</h2>

  <p>
    <a href="https://apps.apple.com/us/app/pocket8/id6758171942">
      📱 Download on the App Store
    </a>
    &nbsp;•&nbsp;
    <a href="https://github.com/jevonlipsey/pico-ios/releases/latest">
      ⬇️ Download the latest build
    </a>
    &nbsp;•&nbsp;
    <a href="https://ko-fi.com/jevonlipsey">
      ☕ Support on Ko-fi
    </a>
  </p>

</div>

https://github.com/user-attachments/assets/ec24f92e-d29a-4319-8293-439487d60b35

## Features

- **Native Engine**: Runs flawlessly on **iOS**, due to the official PICO-8 engine being implemented as a WASM module.
- **Quick Save & Load**: The **only** PICO-8 experience with instant save states. Freeze time and resume anywhere, across devices.

<p align="center">
  <img src="assets/quickload.gif" width="20%" alt="quickload" />
</p>

- **Adaptive Controls**: Custom Gameboy-esque controls with tactile haptics. Works in portrait and landscape. Swap to virtual joystick.

<p align="center">
  <img src="assets/xzero-joystick.gif" width="50%" alt="joystick" />
</p>

- **Smart Library**: Automatically extracts cartridge labels and metadata, presenting your collection in a polished grid. Search, sort, favorites and folders included.

<p align="center">
  <img src="assets/libscroll-new.gif" width="20%" alt="libscroll" />
</p>

- **Multicart Games**: Import all carts of a game (or its ZIP) and Pocket8 works out which ones belong together.
- **Sync & Backup**: Keep carts and saves the same on all your devices through a folder in iCloud Drive, or save everything to one file.
- **Play Together**: Up to 8 players, with gamepads, two sets of touch controls, or other iPhones and iPads nearby over Wi-Fi or Bluetooth. Only one of them needs the game.
- **Mouse Games**: Tap the picture, or use it like a laptop trackpad with click buttons, also with a gamepad.
- **Your Setup**: Move and resize the touch controls, change the keyboard, rewind, fast-forward, record GIFs, or turn on the CRT screen.

## Technical Look

The core engineering challenge was **reconciling the asynchronous nature of mobile file I/O with the synchronous requirements of the Emscripten/WASM virtual file system.**

PICO-8 demands a synchronous file system. Bridging this to mobile required completely reverse-engineering the Emscripten boot sequence.

- **Disposable Engines:** The engine can only start once per page. Every game gets a fresh one in its own frame, which is thrown away when you leave. That frees all of its memory, and the app never has to reload.
- **Cart Codec:** Pocket8 reads and writes the cart format itself, including PICO-8's code compression. That is how it knows titles and authors, and which carts load each other.
- **True State Persistence:** I architected a system that dumps the _entire simulated RAM_ into a serialized blob. I implemented **GZIP** compression to keep these memory snapshots lightweight, allowing for atomic, instant state restoration.

It’s _not_ a browser wrapper; it’s a custom runtime environment built for native mobile hardware. Enjoy the speeds!

## Tech Stack

![Vue.js](https://img.shields.io/badge/Vue.js-35495E?style=for-the-badge&logo=vuedotjs&logoColor=4FC08D)
![Capacitor](https://img.shields.io/badge/Capacitor-1199EE?style=for-the-badge&logo=capacitor&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwindcss&logoColor=white)
![iOS](https://img.shields.io/badge/iOS-000000?style=for-the-badge&logo=apple&logoColor=white)
<!---![Android](https://img.shields.io/badge/Android-3DDC84?style=for-the-badge&logo=android&logoColor=white)--->

## Installation

### iOS (Sideload)

You can sideload Pocket8 via AltStore, SideStore, or Sideloadly.

**Auto-Update Source (Recommended)**
Add the official source to **SideStore** or **AltStore** to get updates automatically (no computer needed!).

1. Copy this URL: `https://raw.githubusercontent.com/jevonlipsey/pico-ios/main/altstore.json`
2. Open SideStore/AltStore -> **Sources** -> **+** -> **Add Source**.

<p align="center">
  <img src="https://i.imgur.com/IEgMrg6.gif" width="20%" alt="Auto-Update Guide" />
</p>

**Manual IPA Install**

1. Download `Pocket8.ipa` from [Releases](https://github.com/jevonlipsey/pico-ios/releases/latest).
2. Sideload via **AltStore**, **SideStore**, or **Sideloadly**.
3. Enable **Developer Mode** in iOS Settings (Settings > General > Device Management > Your Name).

<!---### Android (APK)

1. Download `Pocket8-Android.apk` from [Releases](https://github.com/jevonlipsey/pico-ios/releases/latest).
2. Open the file on your device.
3. If prompted, allow installation from **Unknown Sources**.
   _(Note: Play Protect may ask for confirmation. Click "More Details" -> "Install Anyway".)_
--->
## Project Status

Pocket8 is developed in collaboration with **Zep (Lexaloffle)** to be the official BBS Companion app for PICO-8.
Apart from the PICO-8 engine itself, Pocket8 is a solo dev project designed to bring the community a beautiful native app for mobile.

Currently in the App Store review process now.
<!---
- **iOS:** Our primary focus. Licensed as an official companion for browsing the BBS and playing carts natively.
- **Android:** Experimental Alpha. While we are supporting current testers, please note that an official Lexaloffle Android build is planned for later this year.
--->
### Build from Source

```bash
npm install
npm run sync
npx cap open ios
```

`npm run dev` runs the app in the browser, and `npm run check` runs all tests. See also [starting games from other apps](docs/frontends.md) and [releasing](docs/releasing.md).

## How to Get Games

Pocket8 plays standard `.p8.png` and `.p8` PICO-8 cartridges, also inside a ZIP.

### 1. Find a Game

Tap the **Globe Icon** in the app to open the [Lexaloffle BBS](https://www.lexaloffle.com/bbs/) in your browser. You can also visit [itch.io](https://itch.io/games/tag-pico-8).

### 2. Save the Cartridge

**Important:** You need the **cartridge image file**, not an EXE or a web export.

1.  Find the small square image that looks like a game cartridge (labelled "Cart").
2.  **Desktop:** Right-click the image -> "Save Image As".
3.  **Mobile:** Long-press the cart image -> "Save to Files" / "Download Image".

### 3. Import

Open Pocket8, tap the `+` icon, and select the file you just saved. You can also copy the cart image or its BBS link and choose **Paste**, or share the file to Pocket8 from another app.

> **Coming Soon: Tap to Play**
> I am currently collaborating with Zep (Lexaloffle) on an official integration! Soon, you will be able to hit "Play" directly on the BBS website, and it will automatically launch the game inside Pocket8. This feature is in alpha and may not work for all carts at the moment.

## License & Attribution

- **Pocket8 Source Code**: Licensed under [GPL] (c) 2026 Jevon Lipsey.
- **PICO-8 Engine**: (c) Lexaloffle Games. The engine runtime used for the iOS build and it's information can be found on the Lexaloffle website [here.](https://www.lexaloffle.com/pico-8.php?page=p8rt_ios)
## Acknowledgements

- Zep ([Lexaloffle](https://www.lexaloffle.com/)): For creating the fantasy console and being awesome in general. PICO-8 is a masterpiece of design constraints, I'm so excited to bring it to mobile!

- You: For actually reading the docs. Thanks for the support (:
