import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { utcDay, tideForDay } from "@driftmail/sim";
import { rowsOf } from "@driftmail/db";
import type { Deps } from "./deps.js";

export function leaderboardRoutes(deps: Deps) {
  const r = new Hono();
  r.get("/", async (c) => {
    const db = await deps.db();
    const day = utcDay(deps.now().getTime());
    const [chain, caught, tide] = await Promise.all([
      // Longest chain survived: deepest bottle each player sealed after surviving it.
      db.execute(sql`SELECT p.display_name AS name, max(b.depth)::int AS value FROM bottles b JOIN players p ON p.id = b.sealed_by
        WHERE b.outcome <> 'wrecked' GROUP BY p.id, p.display_name ORDER BY value DESC LIMIT 20`),
      db.execute(sql`SELECT b.id, b.note AS name, b.catches::int AS value, b.depth::int AS depth FROM bottles b WHERE b.catches > 0 ORDER BY b.catches DESC, b.sealed_at LIMIT 20`),
      db.execute(sql`SELECT p.display_name AS name, max(b.score)::int AS value FROM bottles b JOIN players p ON p.id = b.sealed_by
        WHERE b.day = ${day} GROUP BY p.id, p.display_name ORDER BY value DESC LIMIT 20`),
    ]);
    c.header("cache-control", "public, s-maxage=30, stale-while-revalidate=120");
    return c.json({ day, tide: tideForDay(day), chain: rowsOf(chain), caught: rowsOf(caught), tideScores: rowsOf(tide) });
  });
  return r;
}
