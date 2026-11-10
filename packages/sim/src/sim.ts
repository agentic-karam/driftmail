import { Prng, mix } from "./prng.js";
import { FP, TILE, clamp, dirTo, dist2, dx, dy, idiv, mirrorDir } from "./fixed.js";
import { generateLevel, isSolid, type Level } from "./level.js";
import type { EnemyKind, GiftKind, Placement, TrapKind } from "./content.js";
import { isGift, isTrap } from "./content.js";
import type { TideId } from "./tide.js";

export const SIM_VERSION = 1;
export const TICK_HZ = 60;
export const MAX_TICKS = 4 * 60 * TICK_HZ; // the tide comes in after 4 minutes
export const MAX_HP = 3;
export const REVIVE_WINDOW = 10 * TICK_HZ;
export const MAX_REVIVES = 1;

// Input byte: bits 0-4 direction (32 dirs), bit 5 moving, bit 6 dash, bit 7 revive.
export const IN_MOVE = 32;
export const IN_DASH = 64;
export const IN_REVIVE = 128;
export function encodeInput(dir: number, moving: boolean, dash = false, revive = false): number {
  return (dir & 31) | (moving ? IN_MOVE : 0) | (dash ? IN_DASH : 0) | (revive ? IN_REVIVE : 0);
}

export interface SimConfig {
  levelSeed: number;
  tide: TideId;
  placements: Placement[];
}

export type Outcome = "running" | "downed" | "cove" | "wrecked" | "tide";

export interface Player {
  x: number; y: number; vx: number; vy: number;
  hp: number; iframes: number; slow: number; tailwind: number;
  dashCd: number; dashT: number; dir: number;
}
export interface Enemy {
  kind: EnemyKind; x: number; y: number; vx: number; vy: number;
  dir: number; timer: number; alive: boolean;
}
export interface Trap { kind: TrapKind; x: number; y: number; armed: number; done: boolean; inherited: boolean }
export interface Gift { kind: GiftKind; x: number; y: number; taken: boolean; inherited: boolean }
export interface Shell { x: number; y: number; taken: boolean }

/** Cosmetic events for the renderer (sound, shake, particles). Not part of the hash. */
export type SimEvent =
  | { t: "hit"; x: number; y: number; by: string }
  | { t: "shell"; x: number; y: number }
  | { t: "gift"; x: number; y: number; kind: GiftKind }
  | { t: "trap"; x: number; y: number; kind: TrapKind }
  | { t: "pulse"; x: number; y: number }
  | { t: "dash" }
  | { t: "downed" }
  | { t: "revive" }
  | { t: "end"; outcome: Outcome };

export interface SimState {
  level: Level;
  rng: Prng;
  tick: number;
  player: Player;
  enemies: Enemy[];
  traps: Trap[];
  gifts: Gift[];
  shells: Shell[];
  shellsTaken: number;
  outcome: Outcome;
  downedFor: number;
  revivesUsed: number;
  bottleSurvived: boolean;
  checksum: number;
  events: SimEvent[];
}

const center = (t: number) => t * TILE + (TILE >> 1);
const HALF = 5 * FP; // player half-extent

export function createSim(cfg: SimConfig): SimState {
  const level = generateLevel(cfg.levelSeed, cfg.tide, cfg.placements);
  const traps: Trap[] = level.traps.map((t) => ({ kind: t.kind, x: center(t.tx), y: center(t.ty), armed: 0, done: false, inherited: false }));
  const gifts: Gift[] = level.gifts.map((g) => ({ kind: g.kind, x: center(g.tx), y: center(g.ty), taken: false, inherited: false }));
  for (const p of level.placements) {
    if (isTrap(p.kind)) traps.push({ kind: p.kind, x: center(p.tx), y: center(p.ty), armed: 0, done: false, inherited: true });
    else if (isGift(p.kind)) gifts.push({ kind: p.kind, x: center(p.tx), y: center(p.ty), taken: false, inherited: true });
  }
  return {
    level,
    rng: new Prng(mix(cfg.levelSeed, 0xb077e)),
    tick: 0,
    player: { x: center(level.start.tx), y: center(level.start.ty), vx: 0, vy: 0, hp: MAX_HP, iframes: 0, slow: 0, tailwind: 0, dashCd: 0, dashT: 0, dir: 24 },
    enemies: level.enemies.map((e, i) => ({ kind: e.kind, x: center(e.tx), y: center(e.ty), vx: 0, vy: 0, dir: (i * 7) & 31, timer: i * 11, alive: true })),
    traps, gifts,
    shells: level.shells.map((s) => ({ x: center(s.tx), y: center(s.ty), taken: false })),
    shellsTaken: 0,
    outcome: "running",
    downedFor: 0,
    revivesUsed: 0,
    bottleSurvived: false,
    checksum: mix(0x811c9dc5, cfg.levelSeed),
    events: [],
  };
}

function solidAt(s: SimState, x: number, y: number): boolean {
  return isSolid(s.level.solid, Math.floor(x / TILE), Math.floor(y / TILE));
}
function boxHits(s: SimState, x: number, y: number, h: number): boolean {
  return solidAt(s, x - h, y - h) || solidAt(s, x + h - 1, y - h) || solidAt(s, x - h, y + h - 1) || solidAt(s, x + h - 1, y + h - 1);
}
/** Axis-separated move; returns which axes were blocked. */
function moveBody(s: SimState, b: { x: number; y: number; vx: number; vy: number }, h: number): number {
  let blocked = 0;
  const nx = b.x + b.vx;
  if (!boxHits(s, nx, b.y, h)) b.x = nx; else { b.vx = 0; blocked |= 1; }
  const ny = b.y + b.vy;
  if (!boxHits(s, b.x, ny, h)) b.y = ny; else { b.vy = 0; blocked |= 2; }
  return blocked;
}

function damage(s: SimState, by: string): void {
  const p = s.player;
  if (p.iframes > 0 || s.outcome !== "running") return;
  p.hp -= 1;
  p.iframes = 75;
  s.events.push({ t: "hit", x: p.x, y: p.y, by });
  if (p.hp <= 0) {
    s.outcome = "downed";
    s.downedFor = 0;
    p.vx = 0; p.vy = 0;
    s.events.push({ t: "downed" });
  }
}

function end(s: SimState, o: Outcome): void {
  s.outcome = o;
  s.events.push({ t: "end", outcome: o });
}

/** Advances one fixed tick. Pure function of (state, input). */
export function step(s: SimState, input: number): void {
  s.events = [];
  if (s.outcome === "cove" || s.outcome === "wrecked" || s.outcome === "tide") return;
  s.tick++;
  const p = s.player;
  const tide = s.level.tide;

  if (s.outcome === "downed") {
    if ((input & IN_REVIVE) && s.revivesUsed < MAX_REVIVES) {
      s.revivesUsed++;
      s.outcome = "running";
      p.hp = 2;
      p.iframes = 150;
      s.events.push({ t: "revive" });
    } else if (++s.downedFor >= REVIVE_WINDOW || s.revivesUsed >= MAX_REVIVES) {
      end(s, "wrecked");
    }
    fold(s);
    return;
  }

  // Player
  if (input & IN_MOVE) {
    p.dir = tide === "mirrored" ? mirrorDir(input & 31) : input & 31;
    let accel = 60;
    if (p.slow > 0) accel = 30;
    if (p.tailwind > 0) accel = 90;
    p.vx += idiv(dx(p.dir) * accel, 256);
    p.vy += idiv(dy(p.dir) * accel, 256);
  }
  if ((input & IN_DASH) && p.dashCd === 0) {
    p.dashT = 10;
    p.dashCd = 90;
    s.events.push({ t: "dash" });
  }
  if (p.dashT > 0) {
    p.vx += idiv(dx(p.dir) * 120, 256);
    p.vy += idiv(dy(p.dir) * 120, 256);
    p.dashT--;
  }
  if (p.dashCd > 0) p.dashCd--;
  if (tide === "riptide") p.vx += 7;
  const friction = tide === "drift" ? 240 : 218;
  p.vx = idiv(p.vx * friction, 256);
  p.vy = idiv(p.vy * friction, 256);
  p.vx = clamp(p.vx, -900, 900);
  p.vy = clamp(p.vy, -900, 900);
  moveBody(s, p, HALF);
  if (p.iframes > 0) p.iframes--;
  if (p.slow > 0) p.slow--;
  if (p.tailwind > 0) p.tailwind--;

  // Enemies
  for (const e of s.enemies) {
    if (!e.alive) continue;
    e.timer++;
    const d2 = dist2(e.x, e.y, p.x, p.y);
    if (e.kind === "drifter") {
      if (e.timer % 90 === 0) e.dir = s.rng.int(32);
      e.vx = idiv(dx(e.dir) * 110, 256);
      e.vy = idiv(dy(e.dir) * 110, 256);
      if (tide === "riptide") e.vx += 30;
      if (moveBody(s, e, 5 * FP)) e.dir = (e.dir + 16 + s.rng.int(9) - 4) & 31;
      if (d2 < 11 * 11) damage(s, "drifter");
    } else if (e.kind === "snapper") {
      if (d2 < 96 * 96) {
        e.dir = dirTo(p.x - e.x, p.y - e.y);
        e.vx += idiv(dx(e.dir) * 26, 256);
        e.vy += idiv(dy(e.dir) * 26, 256);
      }
      e.vx = idiv(e.vx * 225, 256);
      e.vy = idiv(e.vy * 225, 256);
      moveBody(s, e, 6 * FP);
      if (d2 < 12 * 12) damage(s, "snapper");
    } else {
      // lantern: stationary, emits an expanding ring every 150 ticks
      const phase = e.timer % 150;
      if (phase === 0) s.events.push({ t: "pulse", x: e.x, y: e.y });
      if (phase < 60) {
        const r = phase * 2; // px
        const d = Math.round(Math.sqrt(d2)); // exact for integer squares, deterministic per IEEE-754
        if (Math.abs(d - r) < 6) damage(s, "lantern");
      }
      if (d2 < 10 * 10) damage(s, "lantern");
    }
  }

  // Traps
  for (const t of s.traps) {
    if (t.done) continue;
    const d2 = dist2(t.x, t.y, p.x, p.y);
    switch (t.kind) {
      case "urchin":
        if (d2 < 11 * 11) { damage(s, "urchin"); s.events.push({ t: "trap", x: t.x, y: t.y, kind: t.kind }); }
        break;
      case "whirlpool":
        if (d2 < 64 * 64) {
          const dir = dirTo(t.x - p.x, t.y - p.y);
          p.vx += idiv(dx(dir) * 16, 256);
          p.vy += idiv(dy(dir) * 16, 256);
          if (d2 < 7 * 7) damage(s, "whirlpool");
        }
        break;
      case "net":
        if (d2 < 12 * 12) { p.slow = 150; t.done = true; s.events.push({ t: "trap", x: t.x, y: t.y, kind: t.kind }); }
        break;
      case "mine":
        if (t.armed === 0 && d2 < 30 * 30) t.armed = 1;
        else if (t.armed > 0 && ++t.armed > 40) {
          t.done = true;
          s.events.push({ t: "trap", x: t.x, y: t.y, kind: t.kind });
          if (d2 < 42 * 42) damage(s, "mine");
        }
        break;
    }
  }

  // Gifts & shells
  for (const g of s.gifts) {
    if (g.taken || dist2(g.x, g.y, p.x, p.y) >= 12 * 12) continue;
    g.taken = true;
    if (g.kind === "mending") p.hp = Math.min(MAX_HP, p.hp + 1);
    else p.tailwind = 240;
    s.events.push({ t: "gift", x: g.x, y: g.y, kind: g.kind });
  }
  for (const sh of s.shells) {
    if (sh.taken || dist2(sh.x, sh.y, p.x, p.y) >= 11 * 11) continue;
    sh.taken = true;
    s.shellsTaken++;
    s.events.push({ t: "shell", x: sh.x, y: sh.y });
  }

  if (s.outcome === "running") {
    const cx = center(s.level.cove.tx);
    const cy = center(s.level.cove.ty);
    if (dist2(cx, cy, p.x, p.y) < 14 * 14) {
      s.bottleSurvived = s.level.placements.length > 0;
      end(s, "cove");
    } else if (s.tick >= MAX_TICKS) {
      s.bottleSurvived = s.level.placements.length > 0;
      end(s, "tide");
    }
  }
  fold(s);
}

function fold(s: SimState): void {
  if (s.tick % 30 !== 0 && s.outcome !== "cove" && s.outcome !== "wrecked" && s.outcome !== "tide") return;
  const p = s.player;
  let h = s.checksum;
  for (const v of [s.tick, p.x, p.y, p.vx, p.vy, p.hp, s.shellsTaken, ...s.rng.state()]) h = mix(h, v);
  for (const e of s.enemies) h = mix(mix(h, e.x), e.y);
  s.checksum = h;
}

export function isFinished(s: SimState): boolean {
  return s.outcome === "cove" || s.outcome === "wrecked" || s.outcome === "tide";
}

export interface RunResult {
  outcome: Outcome;
  ticks: number;
  shells: number;
  hp: number;
  revivesUsed: number;
  bottleSurvived: boolean;
  score: number;
  hash: string;
}

export function scoreOf(s: SimState): number {
  let score = s.shellsTaken * 100 + idiv(s.tick, TICK_HZ);
  if (s.outcome === "cove") score += 1000 + idiv(MAX_TICKS - s.tick, TICK_HZ) * 5 + s.player.hp * 50;
  if (s.bottleSurvived && s.outcome !== "wrecked") score += 250;
  return score;
}

export function resultOf(s: SimState): RunResult {
  return {
    outcome: s.outcome,
    ticks: s.tick,
    shells: s.shellsTaken,
    hp: Math.max(0, s.player.hp),
    revivesUsed: s.revivesUsed,
    bottleSurvived: s.bottleSurvived,
    score: scoreOf(s),
    hash: s.checksum.toString(16).padStart(8, "0"),
  };
}
