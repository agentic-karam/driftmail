import { isAdFree } from "./account.js";

/**
 * Rewarded revive. TEST ADS ONLY.
 * - Supporter pack: no ad, the revive is simply granted.
 * - Android (Capacitor): AdMob rewarded with Google's official test unit.
 * - Web: Google IMA SDK playing Google's public sample VAST tag; reward on completion.
 */
export const IMA_TEST_TAG = import.meta.env.VITE_IMA_AD_TAG ||
  "https://pubads.g.doubleclick.net/gampad/ads?iu=/21775744923/external/single_ad_samples&sz=640x480&cust_params=sample_ct%3Dlinear&ciu_szs=300x250%2C728x90&gdfp_req=1&output=vast&unviewed_position_start=1&env=vp&impl=s&correlator=";
export const ADMOB_TEST_REWARDED = "ca-app-pub-3940256099942544/5224354917";

export type AdOutcome = "rewarded" | "skipped" | "unavailable" | "ad-free";

export async function showRewardedAd(): Promise<boolean> {
  const r = await rewardedAd();
  return r !== "skipped";
}

export async function rewardedAd(): Promise<AdOutcome> {
  if (isAdFree()) return "ad-free";
  const cap = (window as unknown as { Capacitor?: { isNativePlatform(): boolean } }).Capacitor;
  if (cap?.isNativePlatform()) {
    const { nativeRewarded } = await import("./ads-native.js");
    return nativeRewarded();
  }
  const { imaRewarded } = await import("./ads-ima.js");
  return imaRewarded(IMA_TEST_TAG);
}
