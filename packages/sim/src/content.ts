export const ENEMY_KINDS = ["drifter", "snapper", "lantern"] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];
export const TRAP_KINDS = ["urchin", "whirlpool", "net", "mine"] as const;
export type TrapKind = (typeof TRAP_KINDS)[number];
export const GIFT_KINDS = ["mending", "tailwind"] as const;
export type GiftKind = (typeof GIFT_KINDS)[number];
export type PlacementKind = TrapKind | GiftKind;
export const PLACEMENT_KINDS: readonly PlacementKind[] = [...TRAP_KINDS, ...GIFT_KINDS];

export function isTrap(k: string): k is TrapKind {
  return (TRAP_KINDS as readonly string[]).includes(k);
}
export function isGift(k: string): k is GiftKind {
  return (GIFT_KINDS as readonly string[]).includes(k);
}

/** A trap or gift a previous player sealed into the bottle, in tile coordinates. */
export interface Placement {
  kind: PlacementKind;
  tx: number;
  ty: number;
}
