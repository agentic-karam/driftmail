import { Hono } from "hono";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { devices, magicLinks, players, entitlements } from "@driftmail/db";
import { isProd, type Deps } from "./deps.js";
import { isUuid, playerForDevice } from "./players.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

export function authRoutes(deps: Deps) {
  const r = new Hono();

  r.post("/magic", async (c) => {
    const device = c.req.header("x-device-id");
    if (!isUuid(device)) return c.json({ error: "missing device" }, 401);
    const { email: raw } = (await c.req.json().catch(() => ({}))) as { email?: string };
    const email = String(raw ?? "").trim().toLowerCase();
    if (!EMAIL.test(email)) return c.json({ error: "Enter a valid email." }, 400);
    const db = await deps.db();
    await playerForDevice(db, device);
    const token = randomBytes(32).toString("base64url");
    await db.insert(magicLinks).values({ tokenHash: sha(token), email, deviceId: device, expiresAt: new Date(deps.now().getTime() + 15 * 60_000) });
    const origin = deps.env.PUBLIC_URL ?? new URL(c.req.url).origin;
    const link = `${origin}/api/auth/verify?token=${token}`;
    if (deps.sendEmail) {
      await deps.sendEmail(email, "Your Driftmail sign-in link", `<p>Tap to sign in to Driftmail and restore your purchases:</p><p><a href="${link}">Sign in</a></p><p>This link expires in 15 minutes.</p>`);
      return c.json({ sent: true });
    }
    // No email provider configured: previews and local dev hand the link back directly.
    if (isProd(deps.env)) return c.json({ error: "Email sign-in is not configured." }, 503);
    return c.json({ sent: false, devLink: link });
  });

  r.get("/verify", async (c) => {
    const token = c.req.query("token") ?? "";
    const db = await deps.db();
    const now = deps.now();
    const [link] = await db.update(magicLinks).set({ usedAt: now })
      .where(and(eq(magicLinks.tokenHash, sha(token)), isNull(magicLinks.usedAt), gt(magicLinks.expiresAt, now))).returning();
    if (!link) return c.redirect("/?signin=expired");
    const devicePlayer = await playerForDevice(db, link.deviceId);
    const [owner] = await db.select().from(players).where(eq(players.email, link.email)).limit(1);
    if (owner && owner.id !== devicePlayer) {
      // The email already belongs to a player: move this device (and its anonymous purchases) over.
      await db.execute(sql`INSERT INTO entitlements (player_id, sku, source, stripe_session_id, granted_at, livemode)
        SELECT ${owner.id}, sku, source, stripe_session_id, granted_at, livemode FROM entitlements WHERE player_id = ${devicePlayer}
        ON CONFLICT DO NOTHING`);
      await db.update(devices).set({ playerId: owner.id }).where(eq(devices.id, link.deviceId));
    } else if (!owner) {
      await db.update(players).set({ email: link.email }).where(eq(players.id, devicePlayer));
    }
    return c.redirect("/?signin=ok");
  });

  r.get("/me", async (c) => {
    const device = c.req.header("x-device-id");
    if (!isUuid(device)) return c.json({ error: "missing device" }, 401);
    const db = await deps.db();
    const playerId = await playerForDevice(db, device);
    const [p] = await db.select().from(players).where(eq(players.id, playerId)).limit(1);
    const ents = await db.select({ sku: entitlements.sku, grantedAt: entitlements.grantedAt }).from(entitlements).where(eq(entitlements.playerId, playerId));
    return c.json({ playerId, email: p?.email ?? null, entitlements: ents.map((e) => e.sku), adFree: ents.some((e) => e.sku === "supporter") });
  });

  return r;
}
