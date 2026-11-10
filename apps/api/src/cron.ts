import { Hono } from "hono";
import { utcDay, tideForDay } from "@driftmail/sim";
import { tideDays, washAshore } from "@driftmail/db";
import type { Deps } from "./deps.js";

/**
 * Reads the bearer token. On this Vercel deployment the platform moves the Authorization header
 * into the JSON-encoded x-vercel-sc-headers header before the function sees it, so check both.
 * A forged x-vercel-sc-headers is harmless: it still has to carry the secret.
 */
export function bearer(h: Headers): string | undefined {
  let raw = h.get("authorization") ?? undefined;
  if (!raw) {
    try {
      const sc = JSON.parse(h.get("x-vercel-sc-headers") ?? "{}") as Record<string, unknown>;
      const v = sc.Authorization ?? sc.authorization;
      if (typeof v === "string") raw = v;
    } catch { /* ignore malformed */ }
  }
  return raw?.replace(/^Bearer\s+/i, "").trim() || undefined;
}

/** Daily job (Vercel Cron, 00:05 UTC): records the new Tide and washes stale bottles ashore. */
export function cronRoutes(deps: Deps) {
  const r = new Hono();
  r.get("/daily", async (c) => {
    const secret = deps.env.CRON_SECRET?.trim();
    const got = bearer(c.req.raw.headers);
    if (!secret || got !== secret) return c.json({ error: "unauthorized" }, 401);
    const db = await deps.db();
    const now = deps.now();
    const day = utcDay(now.getTime());
    const decayed = await washAshore(db, now);
    await db.insert(tideDays).values({ day, tide: tideForDay(day), decayedCount: decayed })
      .onConflictDoUpdate({ target: tideDays.day, set: { decayedCount: decayed, ranAt: now } });
    return c.json({ day, tide: tideForDay(day), washedAshore: decayed });
  });
  // TEMP diagnostic: shape of the moved Authorization value only (type, length, first 7 chars).
  r.get("/diag", (c) => {
    let v: unknown; try { v = (JSON.parse(c.req.header("x-vercel-sc-headers") ?? "{}") as Record<string, unknown>).Authorization; } catch { v = "unparseable"; }
    const str = typeof v === "string" ? v : JSON.stringify(v) ?? "";
    return c.json({ type: Array.isArray(v) ? "array" : typeof v, len: str.length, head: str.slice(0, 7) });
  });
  return r;
}
