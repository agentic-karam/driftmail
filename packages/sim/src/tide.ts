export const TIDES = ["calm", "drift", "fog", "mirrored", "riptide", "swarm"] as const;
export type TideId = (typeof TIDES)[number];

export interface TideInfo {
  id: TideId;
  name: string;
  blurb: string;
}
export const TIDE_INFO: Record<TideId, TideInfo> = {
  calm: { id: "calm", name: "Glass Calm", blurb: "Still water. No modifier." },
  drift: { id: "drift", name: "Low Drift", blurb: "Weightless water: you glide further and stop slower." },
  fog: { id: "fog", name: "Sea Fog", blurb: "Vision shrinks, and more bottles hide in the murk." },
  mirrored: { id: "mirrored", name: "Mirror Tide", blurb: "Left is right. Controls are mirrored." },
  riptide: { id: "riptide", name: "Riptide", blurb: "A current drags everything east." },
  swarm: { id: "swarm", name: "Spawning Season", blurb: "Twice the creatures, twice the shells." },
};

/** UTC day number since epoch. */
export function utcDay(epochMs: number): number {
  return Math.floor(epochMs / 86_400_000);
}
function blockPermutation(block: number): TideId[] {
  const order = [...TIDES] as TideId[];
  let h = (Math.imul(block ^ 0x5bd1e995, 0x01000193) >>> 0) || 1;
  for (let i = order.length - 1; i > 0; i--) {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0;
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j] as TideId, order[i] as TideId];
  }
  return order;
}

/**
 * The Tide for a UTC day. Each block of 6 days is a shuffled permutation of all Tides, so every
 * Tide appears once a block and two consecutive days never share one.
 */
export function tideForDay(day: number): TideId {
  const n = TIDES.length;
  const block = Math.floor(day / n);
  const pos = day - block * n;
  const perm = blockPermutation(block);
  const prevLast = blockPermutation(block - 1)[n - 1];
  if (perm[0] === prevLast) [perm[0], perm[1]] = [perm[1] as TideId, perm[0] as TideId];
  return perm[pos] as TideId;
}
