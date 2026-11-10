import type { Placement, PlacementKind, Replay, RunResult, TideId } from "@driftmail/sim";

export interface Bottle {
  id: string;
  parentId: string | null;
  depth: number;
  levelSeed: number;
  /** Tide the sealer played under (their ghost ran on this population). */
  tide: TideId;
  /** Ancestor placements already in this level (from older bottles), oldest first. */
  inheritedPlacements: Placement[];
  /** The one trap or gift this bottle's sealer added. */
  placement: Placement | null;
  note: string;
  replay: Replay | null;
  sealedBy: string;
  sealedAt: string;
  catches: number;
  /** For "sealed for a friend" bottles; only the link holder can catch first. */
  sealedFor?: string;
}

export interface SealRequest {
  parentId: string | null;
  replay: Replay;
  result: RunResult;
  placement: { kind: PlacementKind; tx: number; ty: number };
  note: string;
  forFriend: boolean;
}

export interface BottleSource {
  readonly online: boolean;
  catchBottle(opts?: { shareCode?: string }): Promise<Bottle | null>;
  seal(req: SealRequest): Promise<{ bottle: Bottle; shareUrl?: string }>;
}
