/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AdOutcome } from "./ads.js";
import { h } from "./ui/dom.js";
import { audio } from "./audio.js";

const SDK = "https://imasdk.googleapis.com/js/sdkloader/ima3.js";
let sdk: Promise<any> | null = null;

function loadSdk(): Promise<any> {
  return (sdk ??= new Promise((resolve, reject) => {
    const w = window as any;
    if (w.google?.ima) return resolve(w.google.ima);
    const s = document.createElement("script");
    s.src = SDK; s.async = true;
    s.onload = () => (w.google?.ima ? resolve(w.google.ima) : reject(new Error("ima missing")));
    s.onerror = () => { sdk = null; reject(new Error("ima blocked")); };
    document.head.append(s);
  }));
}

/** Plays one test ad from Google's public sample tag. Rewards only on completion. */
export async function imaRewarded(tag: string): Promise<AdOutcome> {
  let ima: any;
  try { ima = await Promise.race([loadSdk(), new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 6000))]); }
  catch { return "unavailable"; }
  const video = h("video", { playsinline: true, muted: false, "aria-hidden": "true" }) as HTMLVideoElement;
  const slot = h("div", { class: "ad-slot" });
  const skip = h("button", { class: "btn-ghost ad-close", "aria-label": "Close ad, no revive" }, "Close (no revive)");
  const label = h("p", { class: "muted small" }, "Test ad. Watch to the end to revive.");
  const overlay = h("div", { class: "overlay ad", "data-testid": "ad-overlay" }, h("div", { class: "ad-frame glass" }, label, h("div", { class: "ad-stage" }, video, slot), skip));
  document.body.append(overlay);
  audio.fadeTo(0.15, 0.3);
  const cleanup = () => { overlay.remove(); audio.fadeTo(1, 0.6); };
  return new Promise<AdOutcome>((resolve) => {
    let done = false;
    let manager: any = null;
    const finish = (o: AdOutcome) => { if (done) return; done = true; try { manager?.destroy(); } catch { /* ignore */ } cleanup(); resolve(o); };
    skip.onclick = () => finish("skipped");
    const watchdog = setTimeout(() => finish("unavailable"), 45_000);
    const display = new ima.AdDisplayContainer(slot, video);
    display.initialize();
    const loader = new ima.AdsLoader(display);
    loader.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, () => { clearTimeout(watchdog); finish("unavailable"); });
    loader.addEventListener(ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED, (e: any) => {
      manager = e.getAdsManager(video);
      const E = ima.AdEvent.Type;
      manager.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, () => { clearTimeout(watchdog); finish("unavailable"); });
      manager.addEventListener(E.COMPLETE, () => { clearTimeout(watchdog); finish("rewarded"); });
      manager.addEventListener(E.SKIPPED, () => { clearTimeout(watchdog); finish("skipped"); });
      manager.addEventListener(E.ALL_ADS_COMPLETED, () => { clearTimeout(watchdog); finish("rewarded"); });
      const r = slot.getBoundingClientRect();
      manager.init(Math.max(320, r.width), Math.max(180, r.height), ima.ViewMode.NORMAL);
      manager.start();
    });
    const req = new ima.AdsRequest();
    req.adTagUrl = tag;
    const r = slot.getBoundingClientRect();
    req.linearAdSlotWidth = r.width; req.linearAdSlotHeight = r.height;
    req.nonLinearAdSlotWidth = r.width; req.nonLinearAdSlotHeight = r.height / 3;
    loader.requestAds(req);
  });
}
