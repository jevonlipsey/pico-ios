import { Capacitor, registerPlugin } from "@capacitor/core";
import { Fullscreen } from "@boengli/capacitor-fullscreen";

// android/app/src/main/java/com/jevon/pocket8/PermissionPlugin.java
const Permission = registerPlugin("Permission");

/** Android is an experimental alpha, this is all it needs at startup. */
export async function setUpAndroid(alert) {
  if (Capacitor.getPlatform() !== "android") return;
  try {
    await Fullscreen.activateImmersiveMode();
    const { granted } = await Permission.check();
    if (granted) return;
    await alert({
      title: "Setup required",
      message: "Pocket8 keeps your carts in the Documents folder. Please allow access to all files on the next screen.",
      action: "Open settings",
    });
    await Permission.request();
  } catch (e) {
    console.warn("[android] setup failed", e);
  }
}
