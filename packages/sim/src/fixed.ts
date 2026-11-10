/** Fixed-point helpers. World units are 1/256 px; no floats anywhere in the sim. */
export const FP = 256;
export const TILE = 16 * FP;
/** cos/sin * 256 for 32 directions, hard-coded so no engine's Math.cos is ever consulted. */
export const DIR_X = [256, 251, 237, 213, 181, 142, 98, 50, 0, -50, -98, -142, -181, -213, -237, -251, -256, -251, -237, -213, -181, -142, -98, -50, 0, 50, 98, 142, 181, 213, 237, 251] as const;
export const DIR_Y = [0, 50, 98, 142, 181, 213, 237, 251, 256, 251, 237, 213, 181, 142, 98, 50, 0, -50, -98, -142, -181, -213, -237, -251, -256, -251, -237, -213, -181, -142, -98, -50] as const;

export function dx(dir: number): number {
  return DIR_X[dir & 31] ?? 0;
}
export function dy(dir: number): number {
  return DIR_Y[dir & 31] ?? 0;
}
/** Integer division truncating toward zero (deterministic). */
export function idiv(a: number, b: number): number {
  return Math.trunc(a / b);
}
export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const x = idiv(ax - bx, FP);
  const y = idiv(ay - by, FP);
  return x * x + y * y; // in px^2, exact in doubles
}
/** Nearest of 32 directions from a vector, integer-only (compares cross products). */
export function dirTo(vx: number, vy: number): number {
  let best = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < 32; i++) {
    const d = vx * dx(i) + vy * dy(i);
    if (d > bestDot) {
      bestDot = d;
      best = i;
    }
  }
  return best;
}
/** Mirror a direction horizontally (Tide: mirrored currents). */
export function mirrorDir(dir: number): number {
  return (16 - dir) & 31;
}
