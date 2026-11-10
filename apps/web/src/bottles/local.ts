import { hashString, tideForDay, utcDay, MAX_PLACEMENTS } from "@driftmail/sim";
import type { Bottle, BottleSource, SealRequest } from "./types.js";

const KEY = "driftmail.practice.v1";

/** Offline practice ocean: bottles live in localStorage and form a chain on this device. */
export class LocalBottleSource implements BottleSource {
  readonly online = false;
  private read(): Bottle[] {
    try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Bottle[]; } catch { return []; }
  }
  private write(b: Bottle[]): void {
    try { localStorage.setItem(KEY, JSON.stringify(b.slice(-40))); } catch { /* quota */ }
  }
  async catchBottle(): Promise<Bottle | null> {
    const all = this.read();
    const latest = all[all.length - 1];
    if (latest) return latest;
    return rootBottle(Date.now());
  }
  async seal(req: SealRequest): Promise<{ bottle: Bottle }> {
    const all = this.read();
    const parent = all.find((b) => b.id === req.parentId) ?? null;
    const bottle: Bottle = {
      id: `local-${Date.now().toString(36)}`,
      parentId: req.parentId,
      depth: (parent?.depth ?? 0) + 1,
      levelSeed: req.replay.cfg.levelSeed,
      tide: req.replay.cfg.tide,
      inheritedPlacements: req.replay.cfg.placements.slice(-(MAX_PLACEMENTS - 1)),
      placement: req.placement,
      note: req.note.slice(0, 40),
      replay: req.replay,
      sealedBy: "you",
      sealedAt: new Date().toISOString(),
      catches: 0,
    };
    all.push(bottle);
    this.write(all);
    return { bottle };
  }
}

/** A fresh bottle with no ghost, used when the ocean is empty. */
export function rootBottle(now: number): Bottle {
  const day = utcDay(now);
  return {
    id: "root", parentId: null, depth: 0,
    levelSeed: hashString(`root-${day}-${Math.floor(now / 3_600_000)}`),
    tide: tideForDay(day), inheritedPlacements: [], placement: null,
    note: "The sea is quiet. Be the first.", replay: null,
    sealedBy: "the sea", sealedAt: new Date(now).toISOString(), catches: 0,
  };
}
