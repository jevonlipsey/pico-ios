import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

const isEnabled = () => localStorage.getItem("pico_haptics_enabled") !== "false";

// not every device can do this, and nothing depends on it
const attempt = (work) => {
  if (isEnabled()) work().catch(() => {});
};

export const haptics = {
  impact: (style = ImpactStyle.Light) => attempt(() => Haptics.impact({ style })),
  // one step of something that is slid through
  tick: () => attempt(() => Haptics.impact({ style: ImpactStyle.Light })),
  success: () => attempt(() => Haptics.notification({ type: NotificationType.Success })),
  error: () => attempt(() => Haptics.notification({ type: NotificationType.Error })),
};
