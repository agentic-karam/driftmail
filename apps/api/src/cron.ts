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
  // TEMP diagnostic: reveals only whether CRON_SECRET is set, its length and an 8-char hash prefix.
  r.get("/diag", async (c) => {
    const raw = deps.env.CRON_SECRET;
    if (!raw) return c.json({ set: false });
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const auth = c.req.header("authorization") ?? "";
    return c.json({ set: true, length: raw.length, sha8: hex.slice(0, 8), authHeaderLen: auth.length, authScheme: auth.split(" ")[0] ?? "", headerNames: [...c.req.raw.headers.keys()].sort(), scKeys: (() => { try { return Object.keys(JSON.parse(c.req.header("x-vercel-sc-headers") ?? "{}")); } catch { return ["unparseable"]; } })() });
  });
  return r;
}
