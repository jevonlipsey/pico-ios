import { isIos, Review } from "./native";

const KO_FI = "https://ko-fi.com/jevonlipsey";

/**
 * Apple allows links to other ways of paying only in the App Store of the
 * United States (App Review Guidelines, 3.1.1). Nothing may be unlocked by it.
 */
export async function maySupport() {
  if (!isIos) return false;
  const { country } = await Review.storefront().catch(() => ({}));
  return country === "USA";
}

export const openSupportPage = () => window.open(KO_FI, "_system");
