import type { AdOutcome } from "./ads.js";
import { ADMOB_TEST_REWARDED } from "./ads.js";

/** AdMob rewarded on Android with Google's official TEST unit (never a real unit id). */
export async function nativeRewarded(): Promise<AdOutcome> {
  try {
    const { AdMob, RewardAdPluginEvents } = await import("@capacitor-community/admob");
    await AdMob.initialize({ initializeForTesting: true });
    let rewarded = false;
    const sub = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { rewarded = true; });
    await AdMob.prepareRewardVideoAd({ adId: ADMOB_TEST_REWARDED, isTesting: true });
    await AdMob.showRewardVideoAd();
    await sub.remove();
    return rewarded ? "rewarded" : "skipped";
  } catch {
    return "unavailable";
  }
}
