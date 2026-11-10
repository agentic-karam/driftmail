import { Hono } from "hono";
import { utcDay, tideForDay } from "@driftmail/sim";
import { tideDays, washAshore } from "@driftmail/db";
import type { Deps } from "./deps.js";

/** Daily job (Vercel Cron, 00:05 UTC): records the new Tide and washes stale bottles ashore. */
export function cronRoutes(deps: Deps) {
  const r = new Hono();
  r.get("/daily", async (c) => {
    const secret = deps.env.CRON_SECRET?.trim();
    const got = c.req.header("authorization")?.replace(/^Bearer\s+/i, "").trim();
    if (!secret || got !== secret) return c.json({ error: "unauthorized" }, 401);
    const db = await deps.db();
    const now = deps.now();
    const day = utcDay(now.getTime());
    const decayed = await washAshore(db, now);
    await db.insert(tideDays).values({ day, tide: tideForDay(day), decayedCount: decayed })
      .onConflictDoUpdate({ target: tideDays.day, set: { decayedCount: decayed, ranAt: now } });
    return c.json({ day, tide: tideForDay(day), washedAshore: decayed });
  });
  return r;
}
