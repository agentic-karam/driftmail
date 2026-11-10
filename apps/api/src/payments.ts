import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { rowsOf } from "@driftmail/db";
import type { Deps } from "./deps.js";
import { isUuid, playerForDevice } from "./players.js";

export const SKUS = {
  skin_coral: { name: "Coral Bottle skin", amount: 199, kind: "skin" },
  skin_aurora: { name: "Aurora Bottle skin", amount: 299, kind: "skin" },
  captains_log: { name: "Captain's Log season pass", amount: 499, kind: "pass" },
  supporter: { name: "Supporter pack (removes ads)", amount: 699, kind: "supporter" },
} as const;
export type Sku = keyof typeof SKUS;

/** The slice of the Stripe SDK we use, so tests can stub it. */
export interface StripeLike {
  checkout: { sessions: { create(p: Record<string, unknown>): Promise<{ id: string; url: string | null }> } };
  webhooks: { constructEventAsync(body: string, sig: string, secret: string): Promise<{ id: string; type: string; livemode: boolean; data: { object: Record<string, unknown> } }> };
}

/** TEST MODE ONLY: refuses anything but sk_test_ keys. */
export function assertTestKey(key: string | undefined): string {
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  if (!key.startsWith("sk_test_") && !key.startsWith("rk_test_")) throw new Error("Refusing a non-test Stripe key: Driftmail runs Stripe in test mode only");
  return key;
}

export async function stripeFor(deps: Deps): Promise<StripeLike> {
  if (deps.stripe) return deps.stripe;
  const { default: Stripe } = await import("stripe");
  return new Stripe(assertTestKey(deps.env.STRIPE_SECRET_KEY)) as unknown as StripeLike;
}

export function paymentRoutes(deps: Deps) {
  const r = new Hono();

  r.post("/checkout", async (c) => {
    const device = c.req.header("x-device-id");
    if (!isUuid(device)) return c.json({ error: "missing device" }, 401);
    const { sku } = (await c.req.json().catch(() => ({}))) as { sku?: string };
    if (!sku || !(sku in SKUS)) return c.json({ error: "unknown item" }, 400);
    const item = SKUS[sku as Sku];
    const playerId = await playerForDevice(await deps.db(), device);
    const origin = deps.env.PUBLIC_URL ?? new URL(c.req.url).origin;
    let stripe: StripeLike;
    try { stripe = await stripeFor(deps); } catch (e) { return c.json({ error: (e as Error).message }, 503); }
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: item.amount, product_data: { name: item.name } } }],
      client_reference_id: playerId,
      metadata: { playerId, sku },
      success_url: `${origin}/?purchase=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?purchase=cancelled`,
    });
    return c.json({ url: session.url, id: session.id });
  });

  r.post("/webhook", async (c) => {
    const secret = deps.env.STRIPE_WEBHOOK_SECRET;
    const sig = c.req.header("stripe-signature");
    if (!secret || !sig) return c.json({ error: "signature required" }, 400);
    const raw = await c.req.text(); // raw body is required for signature verification
    let event;
    try {
      event = await (await stripeFor(deps)).webhooks.constructEventAsync(raw, sig, secret);
    } catch {
      return c.json({ error: "bad signature" }, 400);
    }
    if (event.livemode) return c.json({ error: "live events refused (test mode only)" }, 400);
    if (event.type !== "checkout.session.completed") return c.json({ ignored: event.type });
    const s = event.data.object as { id: string; payment_status?: string; metadata?: { playerId?: string; sku?: string } };
    const playerId = s.metadata?.playerId, sku = s.metadata?.sku;
    if (s.payment_status !== "paid" || !isUuid(playerId) || !sku || !(sku in SKUS)) return c.json({ ignored: "unpaid or malformed" });
    // One atomic statement: record the event id and grant only if the id is new. Retries and
    // duplicate deliveries are no-ops; the (player, sku) key also blocks double grants.
    const db = await deps.db();
    const res = await db.execute(sql`
      WITH ev AS (
        INSERT INTO stripe_events (id, type) VALUES (${event.id}, ${event.type}) ON CONFLICT (id) DO NOTHING RETURNING id
      ), granted AS (
        INSERT INTO entitlements (player_id, sku, source, stripe_session_id, livemode)
        SELECT ${playerId}, ${sku}, 'stripe', ${s.id}, false WHERE EXISTS (SELECT 1 FROM ev)
        ON CONFLICT DO NOTHING RETURNING sku
      ) SELECT (SELECT count(*) FROM ev)::int AS new_event, (SELECT count(*) FROM granted)::int AS granted`);
    const row = rowsOf<{ new_event: number; granted: number }>(res)[0];
    return c.json({ received: true, duplicate: !row?.new_event, granted: Boolean(row?.granted) });
  });

  return r;
}
