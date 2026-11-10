import { b64Decode, b64Encode, rleDecode, rleEncode } from "./codec.js";
import { createSim, isFinished, resultOf, step, MAX_TICKS, REVIVE_WINDOW, SIM_VERSION, type RunResult, type SimConfig, type SimState } from "./sim.js";
import { TIDES } from "./tide.js";
import { PLACEMENT_KINDS } from "./content.js";

export interface Replay {
  v: number;
  cfg: SimConfig;
  /** RLE + base64url encoded input bytes, one per tick. */
  inputs: string;
}

export class ReplayRecorder {
  private bytes: number[] = [];
  constructor(readonly cfg: SimConfig) {}
  record(input: number): void {
    this.bytes.push(input & 0xff);
  }
  get length(): number {
    return this.bytes.length;
  }
  finish(): Replay {
    return { v: SIM_VERSION, cfg: this.cfg, inputs: b64Encode(rleEncode(Uint8Array.from(this.bytes))) };
  }
}

export const MAX_REPLAY_TICKS = MAX_TICKS + REVIVE_WINDOW + 1;

export function decodeInputs(r: Replay): Uint8Array {
  return rleDecode(b64Decode(r.inputs), MAX_REPLAY_TICKS);
}

/** Shape validation for untrusted replays (the server never trusts the client). */
export function validateReplayShape(x: unknown): x is Replay {
  if (!x || typeof x !== "object") return false;
  const r = x as Record<string, unknown>;
  const cfg = r.cfg as Record<string, unknown> | undefined;
  if (r.v !== SIM_VERSION || typeof r.inputs !== "string" || r.inputs.length > 200_000 || !cfg) return false;
  if (typeof cfg.levelSeed !== "number" || !Number.isInteger(cfg.levelSeed) || cfg.levelSeed < 0 || cfg.levelSeed > 0xffffffff) return false;
  if (!(TIDES as readonly unknown[]).includes(cfg.tide)) return false;
  if (!Array.isArray(cfg.placements) || cfg.placements.length > 8) return false;
  return cfg.placements.every((p: unknown) => {
    const q = p as Record<string, unknown>;
    return q && (PLACEMENT_KINDS as readonly unknown[]).includes(q.kind) && Number.isInteger(q.tx) && Number.isInteger(q.ty);
  });
}

export interface PlaybackOptions {
  /** Called after every tick, e.g. to capture ghost positions. */
  onTick?: (s: SimState) => void;
}

/** Re-simulates a replay from scratch. Used by the server to validate and by the client for ghosts. */
export function simulateReplay(r: Replay, opts: PlaybackOptions = {}): RunResult & { consumed: number; trailing: number } {
  const inputs = decodeInputs(r);
  const s = createSim(r.cfg);
  let i = 0;
  while (i < inputs.length && !isFinished(s)) {
    step(s, inputs[i] as number);
    i++;
    opts.onTick?.(s);
  }
  return { ...resultOf(s), consumed: i, trailing: inputs.length - i };
}

/** Ghost track: player position per tick, in pixels, as a flat Int16Array [x0,y0,x1,y1,...]. */
export function ghostTrack(r: Replay): Int16Array {
  const pts: number[] = [];
  simulateReplay(r, { onTick: (s) => pts.push(s.player.x >> 8, s.player.y >> 8) });
  return Int16Array.from(pts);
}
