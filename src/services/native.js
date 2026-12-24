import { Capacitor, registerPlugin } from "@capacitor/core";

export const isNative = Capacitor.isNativePlatform();
export const isIos = Capacitor.getPlatform() === "ios";

// ios/App/App/*Plugin.swift
export const Review = registerPlugin("Review");
export const Pocket8 = registerPlugin("Pocket8");
export const Nearby = registerPlugin("Nearby");

/** True when a picker or the share sheet was closed without choosing. */
export const wasCancelled = (e) =>
  e?.name === "AbortError" || /cancell?ed|abort|dismiss/i.test(e?.message || "");
