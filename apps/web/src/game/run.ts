import Phaser from "phaser";
import { RunScene, type RunParams } from "./scene.js";
import { getSettings } from "../settings.js";

export interface RunHandle {
  revive(): void;
  togglePause(): void;
  destroy(): void;
}

/**
 * The canvas is rendered at device pixels (CSS size x devicePixelRatio) and shown at CSS size, so
 * the game is pin-sharp on 1080p, Retina and 4K screens instead of being upscaled by the browser.
 */
export function renderScale(): number {
  const dpr = window.devicePixelRatio || 1;
  // Capped at 2x: above that the extra pixels are invisible at arm's length but cost 2.25x the fill
  // rate, which mid-range phones (and software GL in CI) pay for in dropped frames.
  return Math.max(1, Math.min(dpr, getSettings().lowFx ? 1.5 : 2));
}

export async function launchRun(parent: HTMLElement, params: RunParams): Promise<RunHandle> {
  const dpr = renderScale();
  const cssW = () => parent.clientWidth || window.innerWidth || 360;
  const cssH = () => parent.clientHeight || window.innerHeight || 640;
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#030A14",
    scale: { mode: Phaser.Scale.NONE, width: Math.round(cssW() * dpr), height: Math.round(cssH() * dpr), zoom: 1 / dpr },
    render: { antialias: true, powerPreference: "high-performance", roundPixels: false, mipmapFilter: "LINEAR_MIPMAP_LINEAR" },
    fps: { target: 60, smoothStep: true },
    audio: { noAudio: true }, // all audio goes through our own Web Audio engine
    banner: false,
    input: { gamepad: false, mouse: false, touch: false, keyboard: false }, // InputHub owns input
  });
  game.registry.set("dpr", dpr);
  await new Promise<void>((r) => game.events.once(Phaser.Core.Events.READY, () => r()));
  const ro = new ResizeObserver(() => {
    const w = Math.round(cssW() * dpr), h = Math.round(cssH() * dpr);
    if (w !== game.scale.width || h !== game.scale.height) game.scale.resize(w, h);
  });
  ro.observe(parent);
  game.scene.add("run", RunScene, true, params);
  const scene = () => game.scene.getScene("run") as RunScene;
  if (import.meta.env.VITE_E2E === "1") {
    (window as unknown as { driftmailE2E: unknown }).driftmailE2E = {
      autopilot: () => { scene().turbo = true; },
      probe: () => scene().probe(),
      scene: () => scene(),
    };
  }
  return {
    revive: () => scene().revive(),
    togglePause: () => { const s = scene(); s.setPaused(!(s as unknown as { paused: boolean }).paused); },
    destroy: () => { ro.disconnect(); game.destroy(true); },
  };
}
