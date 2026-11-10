import { eq, sql } from "drizzle-orm";
import { devices, players, type Db } from "@driftmail/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

/** Resolves (or creates) the player behind an anonymous device id. */
export async function playerForDevice(db: Db, deviceId: string): Promise<string> {
  const found = await db.select({ playerId: devices.playerId }).from(devices).where(eq(devices.id, deviceId)).limit(1);
  if (found[0]) {
    await db.update(devices).set({ lastSeenAt: sql`now()` }).where(eq(devices.id, deviceId));
    return found[0].playerId;
  }
  const [p] = await db.insert(players).values({}).returning({ id: players.id });
  if (!p) throw new Error("could not create player");
  // A concurrent first request may have won the race; keep whichever device row exists.
  await db.insert(devices).values({ id: deviceId, playerId: p.id }).onConflictDoNothing();
  const again = await db.select({ playerId: devices.playerId }).from(devices).where(eq(devices.id, deviceId)).limit(1);
  return again[0]?.playerId ?? p.id;
}
