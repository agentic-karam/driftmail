import Phaser from "phaser";
import { RunScene, type RunParams } from "./scene.js";

export interface RunHandle {
  revive(): void;
  togglePause(): void;
  destroy(): void;
}

export async function launchRun(parent: HTMLElement, params: RunParams): Promise<RunHandle> {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#06121F",
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth || 360, height: parent.clientHeight || 640 },
    render: { antialias: true, powerPreference: "high-performance" },
    fps: { target: 60, smoothStep: true },
    audio: { noAudio: true }, // all audio goes through our own Web Audio engine
    banner: false,
    input: { gamepad: false },
  });
  await new Promise<void>((r) => game.events.once(Phaser.Core.Events.READY, () => r()));
  game.scene.add("run", RunScene, true, params);
  const scene = () => game.scene.getScene("run") as RunScene;
  if (import.meta.env.VITE_E2E === "1") {
    (window as unknown as { driftmailE2E: unknown }).driftmailE2E = {
      autopilot: () => { scene().turbo = true; },
      probe: () => scene().probe(),
    };
  }
  return {
    revive: () => scene().revive(),
    togglePause: () => { const s = scene(); s.setPaused(!(s as unknown as { paused: boolean }).paused); },
    destroy: () => game.destroy(true),
  };
}
