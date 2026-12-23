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

**Copy link** in the menu of a game gives you its link, for example for a Home Screen shortcut.
