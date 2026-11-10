import { Hono } from "hono";
import { and, desc, eq, sql, isNull, isNotNull, or, gt } from "drizzle-orm";
import { gunzipSync, gzipSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import {
  validateReplayShape, simulateReplay, generateLevel, isValidPlacement, tideForDay, utcDay, hashString,
  MAX_PLACEMENTS, PLACEMENT_KINDS, type Placement, type Replay,
} from "@driftmail/sim";
import { bottles, catches, ancestry, descendantCount } from "@driftmail/db";
import type { Deps } from "./deps.js";
import { isUuid, playerForDevice } from "./players.js";

const DECAY_MS = 72 * 3600_000;
type Vars = { Variables: { playerId: string } };

export function rootSeeds(now: Date): number[] {
  const day = utcDay(now.getTime());
  const hour = Math.floor(now.getTime() / 3_600_000);
  return [hour, hour - 1, hour - 2].map((h) => hashString(`root-${day}-${h}`)).concat([hashString(`root-${day - 1}-${hour - 1}`), hashString(`root-${day - 1}-${hour - 2}`)]);
}

export function expectedPlacements(parent: { inheritedPlacements: unknown; placement: unknown }): Placement[] {
  const inh = (parent.inheritedPlacements as Placement[]) ?? [];
  const p = parent.placement as Placement | null;
  return [...inh, ...(p ? [p] : [])].slice(-MAX_PLACEMENTS);
}

const samePlacements = (a: Placement[], b: Placement[]) =>
  a.length === b.length && a.every((p, i) => p.kind === b[i]?.kind && p.tx === b[i]?.tx && p.ty === b[i]?.ty);

export function cleanNote(s: unknown): string {
  // eslint-disable-next-line no-control-regex
  return typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 40) : "";
}

function toClient(b: typeof bottles.$inferSelect) {
  return {
    id: b.id, parentId: b.parentId, depth: b.depth, levelSeed: b.levelSeed, tide: b.tide,
    inheritedPlacements: b.inheritedPlacements, placement: b.placement, note: b.note,
    replay: JSON.parse(gunzipSync(b.replay).toString("utf8")) as Replay,
    sealedBy: "a sailor", sealedAt: b.sealedAt, catches: b.catches, score: b.score, outcome: b.outcome,
  };
}

export function bottleRoutes(deps: Deps) {
  const r = new Hono<Vars>();

  r.use("*", async (c, next) => {
    const device = c.req.header("x-device-id");
    if (!isUuid(device)) return c.json({ error: "missing or invalid x-device-id" }, 401);
    c.set("playerId", await playerForDevice(await deps.db(), device));
    await next();
  });

  r.post("/catch", async (c) => {
    const db = await deps.db();
    const me = c.get("playerId");
    const now = deps.now();
    const day = utcDay(now.getTime());
    const share = c.req.query("share");
    let picked: typeof bottles.$inferSelect | undefined;
    if (share) {
      [picked] = await db.select().from(bottles).where(and(eq(bottles.shareCode, share), eq(bottles.status, "drifting"))).limit(1);
      if (!picked) return c.json({ error: "That bottle has washed ashore or never existed." }, 404);
      if (picked.sealedBy === me) return c.json({ error: "You sealed this bottle. Send the link to a friend." }, 409);
      if (picked.shareClaimedAt === null) {
        // First catch belongs to whoever holds the link: claim atomically.
        const claimed = await db.update(bottles).set({ shareClaimedAt: now }).where(and(eq(bottles.id, picked.id), isNull(bottles.shareClaimedAt))).returning({ id: bottles.id });
        if (!claimed.length) return c.json({ error: "Someone already caught this one first." }, 409);
      }
    } else {
      const cutoff = new Date(now.getTime() - DECAY_MS);
      [picked] = await db.select().from(bottles).where(and(
        eq(bottles.status, "drifting"),
        gt(bottles.sealedAt, cutoff),
        sql`${bottles.sealedBy} <> ${me}`,
        or(isNull(bottles.shareCode), isNotNull(bottles.shareClaimedAt)),
        sql`NOT EXISTS (SELECT 1 FROM ${catches} WHERE ${catches.bottleId} = ${bottles.id} AND ${catches.playerId} = ${me})`,
      )).orderBy(bottles.catches, sql`random()`).limit(1);
      if (!picked) return c.json({ bottle: null });
    }
    const inserted = await db.insert(catches).values({ bottleId: picked.id, playerId: me, day }).onConflictDoNothing().returning({ b: catches.bottleId });
    if (inserted.length) await db.update(bottles).set({ catches: sql`${bottles.catches} + 1` }).where(eq(bottles.id, picked.id));
    return c.json({ bottle: toClient({ ...picked, catches: picked.catches + inserted.length }) });
  });

  r.post("/", async (c) => {
    const db = await deps.db();
    const me = c.get("playerId");
    const now = deps.now();
    const today = utcDay(now.getTime());
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return c.json({ error: "bad json" }, 400);
    const { replay, result, placement, parentId } = body as { replay: unknown; result: Record<string, unknown>; placement: Placement; parentId: string | null };
    if (!validateReplayShape(replay)) return c.json({ error: "replay rejected", reason: "malformed" }, 422);
    if (!placement || !(PLACEMENT_KINDS as readonly string[]).includes(placement.kind)) return c.json({ error: "invalid placement" }, 400);

    // 1. The level must be the one the parent bottle hands out.
    let depth = 0, rootId: string | null = null, allowedTides = [tideForDay(today)];
    if (parentId) {
      if (!isUuid(parentId)) return c.json({ error: "bad parent" }, 400);
      const [parent] = await db.select().from(bottles).where(eq(bottles.id, parentId)).limit(1);
      if (!parent) return c.json({ error: "parent not found" }, 404);
      const [caught] = await db.select().from(catches).where(and(eq(catches.bottleId, parentId), eq(catches.playerId, me))).limit(1);
      if (!caught) return c.json({ error: "replay rejected", reason: "you never caught the parent bottle" }, 422);
      if (replay.cfg.levelSeed !== parent.levelSeed) return c.json({ error: "replay rejected", reason: "seed mismatch" }, 422);
      if (!samePlacements(replay.cfg.placements, expectedPlacements(parent))) return c.json({ error: "replay rejected", reason: "placements mismatch" }, 422);
      allowedTides = [tideForDay(caught.day), tideForDay(today)];
      depth = parent.depth + 1;
      rootId = parent.rootId ?? parent.id;
    } else {
      if (!rootSeeds(now).includes(replay.cfg.levelSeed)) return c.json({ error: "replay rejected", reason: "unknown root seed" }, 422);
      if (replay.cfg.placements.length) return c.json({ error: "replay rejected", reason: "root has no placements" }, 422);
    }
    if (!allowedTides.includes(replay.cfg.tide)) return c.json({ error: "replay rejected", reason: "wrong tide" }, 422);

    // 2. Re-simulate from scratch and compare with what the client claims.
    let sim;
    try { sim = simulateReplay(replay); } catch (e) { return c.json({ error: "replay rejected", reason: (e as Error).message }, 422); }
    if (sim.outcome === "running" || sim.outcome === "downed") return c.json({ error: "replay rejected", reason: "run not finished" }, 422);
    if (sim.trailing > 0) return c.json({ error: "replay rejected", reason: "inputs after the run ended" }, 422);
    if (!result || sim.hash !== result.hash || sim.score !== result.score || sim.outcome !== result.outcome)
      return c.json({ error: "replay rejected", reason: "result does not match re-simulation" }, 422);

    // 3. The new placement must be on open water away from the start.
    const level = generateLevel(replay.cfg.levelSeed, replay.cfg.tide);
    if (!isValidPlacement(level.solid, level.start, placement)) return c.json({ error: "invalid placement" }, 400);

    const shareCode = body.forFriend === true ? randomBytes(9).toString("base64url") : null;
    const [row] = await db.insert(bottles).values({
      parentId: parentId ?? null, rootId, depth, levelSeed: replay.cfg.levelSeed, tide: replay.cfg.tide,
      inheritedPlacements: replay.cfg.placements, placement: { kind: placement.kind, tx: placement.tx, ty: placement.ty },
      note: cleanNote(body.note), replay: gzipSync(JSON.stringify(replay)), replayHash: sim.hash,
      score: sim.score, outcome: sim.outcome, ticks: sim.ticks, sealedBy: me, day: today, shareCode,
    }).returning();
    if (!row) return c.json({ error: "insert failed" }, 500);
    if (!rootId) await db.update(bottles).set({ rootId: row.id }).where(eq(bottles.id, row.id));
    const origin = deps.env.PUBLIC_URL ?? new URL(c.req.url).origin;
    return c.json({ bottle: toClient(row), ...(shareCode ? { shareUrl: `${origin}/?b=${shareCode}` } : {}) }, 201);
  });

  r.get("/:id/ancestry", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);
    const db = await deps.db();
    const [chain, branches] = await Promise.all([ancestry(db, id), descendantCount(db, id)]);
    return c.json({ chain, descendants: branches });
  });

  r.get("/mine", async (c) => {
    const db = await deps.db();
    const rows = await db.select({ id: bottles.id, depth: bottles.depth, note: bottles.note, catches: bottles.catches, status: bottles.status, sealedAt: bottles.sealedAt })
      .from(bottles).where(eq(bottles.sealedBy, c.get("playerId"))).orderBy(desc(bottles.sealedAt)).limit(30);
    return c.json({ bottles: rows });
  });

  return r;
}
