import { Prng, mix } from "./prng.js";
import { TIDES, type TideId } from "./tide.js";
import type { EnemyKind, GiftKind, Placement, TrapKind } from "./content.js";
import { TRAP_KINDS, GIFT_KINDS } from "./content.js";

export const COLS = 28;
export const ROWS = 44;

export interface Spawn<K> {
  kind: K;
  tx: number;
  ty: number;
}
export interface Level {
  seed: number;
  tide: TideId;
  cols: number;
  rows: number;
  /** 1 = rock, 0 = open water. Row-major. */
  solid: Uint8Array;
  start: { tx: number; ty: number };
  cove: { tx: number; ty: number };
  enemies: Spawn<EnemyKind>[];
  traps: Spawn<TrapKind>[];
  gifts: Spawn<GiftKind>[];
  shells: { tx: number; ty: number }[];
  /** Placements from the bottle that survived validation. */
  placements: Placement[];
}

const idx = (x: number, y: number) => y * COLS + x;

export function isSolid(solid: Uint8Array, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
  return solid[idx(tx, ty)] === 1;
}

function carve(solid: Uint8Array, cx: number, cy: number, r: number): void {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++)
      if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) solid[idx(x, y)] = 0;
}

function generateGeometry(seed: number) {
  const rng = new Prng(seed);
  let solid = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const border = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
      solid[idx(x, y)] = border || rng.chance(112) ? 1 : 0;
    }
  for (let it = 0; it < 4; it++) {
    const next = new Uint8Array(solid);
    for (let y = 1; y < ROWS - 1; y++)
      for (let x = 1; x < COLS - 1; x++) {
        let n = 0;
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) if ((ox || oy) && solid[idx(x + ox, y + oy)] === 1) n++;
        next[idx(x, y)] = n >= 5 ? 1 : n <= 2 ? 0 : (solid[idx(x, y)] as number);
      }
    solid = next;
  }
  const start = { tx: (COLS >> 1) + rng.range(-3, 3), ty: ROWS - 4 };
  const cove = { tx: rng.range(4, COLS - 5), ty: 3 };
  // Guarantee a route: biased random walk from start to cove, 3 tiles wide.
  let x = start.tx;
  let y = start.ty;
  let guard = 0;
  while ((x !== cove.tx || y !== cove.ty) && guard++ < 4000) {
    carve(solid, x, y, 1);
    const r = rng.int(10);
    if (r < 5 && y > cove.ty) y--;
    else if (r < 8) x += x < cove.tx ? 1 : x > cove.tx ? -1 : 0;
    else x += rng.chance(128) ? 1 : -1;
    x = Math.max(2, Math.min(COLS - 3, x));
  }
  carve(solid, start.tx, start.ty, 2);
  carve(solid, cove.tx, cove.ty, 2);
  // Fill pockets not reachable from the start so every spawn is reachable.
  const seen = new Uint8Array(COLS * ROWS);
  const stack = [idx(start.tx, start.ty)];
  seen[stack[0] as number] = 1;
  while (stack.length) {
    const i = stack.pop() as number;
    const cx = i % COLS;
    const cy = (i - cx) / COLS;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + ox;
      const ny = cy + oy;
      const j = idx(nx, ny);
      if (!isSolid(solid, nx, ny) && !seen[j]) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  for (let i = 0; i < solid.length; i++) if (!seen[i]) solid[i] = 1;
  return { solid, start, cove };
}

/**
 * Builds a level. Geometry depends only on the seed, so a ghost recorded on this seed always
 * fits the walls. The Tide changes how the level is populated (counts, layout of spawns).
 */
export function generateLevel(seed: number, tide: TideId, placements: readonly Placement[] = []): Level {
  const { solid, start, cove } = generateGeometry(seed >>> 0);
  const rng = new Prng(mix(seed, TIDES.indexOf(tide) + 1));
  const open: { tx: number; ty: number }[] = [];
  for (let y = 1; y < ROWS - 1; y++)
    for (let x = 1; x < COLS - 1; x++) {
      if (isSolid(solid, x, y)) continue;
      const farFromStart = Math.abs(x - start.tx) + Math.abs(y - start.ty) > 7;
      const farFromCove = Math.abs(x - cove.tx) + Math.abs(y - cove.ty) > 2;
      if (farFromStart && farFromCove) open.push({ tx: x, ty: y });
    }
  const used = new Set<number>();
  const take = () => {
    for (let tries = 0; tries < 64 && open.length; tries++) {
      const p = open[rng.int(open.length)] as { tx: number; ty: number };
      const k = idx(p.tx, p.ty);
      if (!used.has(k)) {
        used.add(k);
        return p;
      }
    }
    return null;
  };
  const mult = tide === "swarm" ? 2 : 1;
  const enemies: Spawn<EnemyKind>[] = [];
  const counts: [EnemyKind, number][] = [["drifter", 4 * mult], ["snapper", 2 * mult], ["lantern", 2 * mult]];
  for (const [kind, n] of counts)
    for (let i = 0; i < n; i++) {
      const p = take();
      if (p) enemies.push({ kind, ...p });
    }
  const traps: Spawn<TrapKind>[] = [];
  for (let i = 0; i < 4; i++) {
    const p = take();
    if (p) traps.push({ kind: TRAP_KINDS[(i + rng.int(4)) % 4] as TrapKind, ...p });
  }
  const gifts: Spawn<GiftKind>[] = [];
  const g = take();
  if (g) gifts.push({ kind: GIFT_KINDS[rng.int(2)] as GiftKind, ...g });
  const shells: { tx: number; ty: number }[] = [];
  const shellCount = tide === "swarm" ? 24 : tide === "fog" ? 16 : 12;
  for (let i = 0; i < shellCount; i++) {
    const p = take();
    if (p) shells.push(p);
  }
  const valid = placements.filter((p) => isValidPlacement(solid, start, p)).slice(-MAX_PLACEMENTS);
  return { seed: seed >>> 0, tide, cols: COLS, rows: ROWS, solid, start, cove, enemies, traps, gifts, shells, placements: valid };
}

/** At most this many ancestor placements stack up in a level, so deep chains get harder. */
export const MAX_PLACEMENTS = 5;

export function isValidPlacement(solid: Uint8Array, start: { tx: number; ty: number }, p: Placement): boolean {
  if (!Number.isInteger(p.tx) || !Number.isInteger(p.ty)) return false;
  if (isSolid(solid, p.tx, p.ty)) return false;
  return Math.abs(p.tx - start.tx) + Math.abs(p.ty - start.ty) > 4;
}
