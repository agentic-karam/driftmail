import { sql } from "drizzle-orm";
import { rowsOf, type Db } from "./client.js";

export interface AncestryRow {
  id: string;
  parent_id: string | null;
  depth: number;
  hop: number;
  note: string;
  score: number;
  outcome: string;
  sealed_at: string;
  catches: number;
  display_name: string;
}

/** Walks a bottle's ancestry back to its root with a recursive CTE (capped for safety). */
export async function ancestry(db: Db, bottleId: string, maxHops = 200): Promise<AncestryRow[]> {
  const res = await db.execute(sql`
    WITH RECURSIVE chain AS (
      SELECT b.id, b.parent_id, b.depth, 0 AS hop, b.note, b.score, b.outcome, b.sealed_at, b.catches, b.sealed_by
      FROM bottles b WHERE b.id = ${bottleId}
      UNION ALL
      SELECT p.id, p.parent_id, p.depth, c.hop + 1, p.note, p.score, p.outcome, p.sealed_at, p.catches, p.sealed_by
      FROM bottles p JOIN chain c ON p.id = c.parent_id
      WHERE c.hop < ${maxHops}
    )
    SELECT chain.id, chain.parent_id, chain.depth, chain.hop, chain.note, chain.score, chain.outcome,
           chain.sealed_at, chain.catches, pl.display_name
    FROM chain JOIN players pl ON pl.id = chain.sealed_by
    ORDER BY chain.hop`);
  return rowsOf<AncestryRow>(res).map((r) => ({ ...r, depth: Number(r.depth), hop: Number(r.hop), score: Number(r.score), catches: Number(r.catches) }));
}

/** Descendant count (branch size) via recursive CTE, used for the chain view. */
export async function descendantCount(db: Db, bottleId: string): Promise<number> {
  const res = await db.execute(sql`
    WITH RECURSIVE tree AS (
      SELECT id FROM bottles WHERE parent_id = ${bottleId}
      UNION ALL SELECT b.id FROM bottles b JOIN tree t ON b.parent_id = t.id
    ) SELECT count(*)::int AS n FROM tree`);
  return Number(rowsOf<{ n: number }>(res)[0]?.n ?? 0);
}

/** Uncaught bottles older than 72h wash ashore (archived). Returns how many. */
export async function washAshore(db: Db, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - 72 * 3600_000).toISOString();
  const res = await db.execute(sql`
    UPDATE bottles SET status = 'ashore', archived_at = ${now.toISOString()}
    WHERE status = 'drifting' AND catches = 0 AND sealed_at < ${cutoff}
    RETURNING id`);
  return rowsOf(res).length;
}
