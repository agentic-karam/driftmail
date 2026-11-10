import { beforeAll, describe, expect, it } from "vitest";
import Stripe from "stripe";
import { createPgliteDb, type Db } from "@driftmail/db";
import { botReplay, decodeInputs, ReplayRecorder, simulateReplay, tideForDay, utcDay, hashString, generateLevel, type Replay, type SimConfig } from "@driftmail/sim";
import { createApp } from "../src/app.js";
import { assertTestKey, type StripeLike } from "../src/payments.js";
import { expectedPlacements } from "../src/bottles.js";

const WEBHOOK_SECRET = "whsec_test_driftmail";
const realStripe = new Stripe("sk_test_dummy_for_signatures");
const stripeStub: StripeLike = {
  checkout: { sessions: { create: async (p) => ({ id: "cs_test_1", url: `https://checkout.stripe.com/c/pay/cs_test_1#${(p.metadata as { sku: string }).sku}` }) } },
  webhooks: { constructEventAsync: (b, s, k) => realStripe.webhooks.constructEventAsync(b, s, k) as never },
};

let now = new Date("2026-11-10T12:00:00Z");
let db: Db;
let app: ReturnType<typeof createApp>;
const dev = { a: crypto.randomUUID(), b: crypto.randomUUID(), c: crypto.randomUUID(), d: crypto.randomUUID() };

const call = async (path: string, device: string | null, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
  const res = await app.request(`/api${path}`, {
    method: init.method ?? "GET",
    headers: { "content-type": "application/json", ...(device ? { "x-device-id": device } : {}), ...(init.headers ?? {}) },
    ...(init.body !== undefined ? { body: typeof init.body === "string" ? init.body : JSON.stringify(init.body) } : {}),
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, any>, res };
};

function finishedRun(cfg: SimConfig, seed = 1): { replay: Replay; result: ReturnType<typeof simulateReplay> } {
  const replay = botReplay(cfg, seed, 15_000);
  return { replay, result: simulateReplay(replay) };
}
const spotFor = (cfg: SimConfig) => {
  const l = generateLevel(cfg.levelSeed, cfg.tide);
  for (let y = 2; y < l.rows; y++) for (let x = 2; x < l.cols; x++)
    if (!l.solid[y * l.cols + x] && Math.abs(x - l.start.tx) + Math.abs(y - l.start.ty) > 6) return { tx: x, ty: y };
  throw new Error("no spot");
};

beforeAll(async () => {
  db = await createPgliteDb();
  app = createApp({ db: async () => db, now: () => now, env: { CRON_SECRET: "cron-test", STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, VERCEL_ENV: "preview" }, stripe: stripeStub });
});

describe("bottle lifecycle", () => {
  let rootId = "", childId = "";
  const today = () => utcDay(now.getTime());

  it("rejects requests without a device id", async () => {
    expect((await call("/bottles/catch", null, { method: "POST", body: {} })).status).toBe(401);
  });

  it("returns no bottle when the ocean is empty", async () => {
    expect((await call("/bottles/catch", dev.a, { method: "POST", body: {} })).body.bottle).toBeNull();
  });

  it("seals a root bottle after re-simulating the replay", async () => {
    const cfg = { levelSeed: hashString(`root-${today()}-${Math.floor(now.getTime() / 3_600_000)}`), tide: tideForDay(today()), placements: [] };
    const { replay, result } = finishedRun(cfg, 7);
    const r = await call("/bottles", dev.a, { method: "POST", body: { parentId: null, replay, result, placement: { kind: "mine", ...spotFor(cfg) }, note: "  hello\u0007 sailor  ", forFriend: false } });
    expect(r.status).toBe(201);
    expect(r.body.bottle.note).toBe("hello sailor");
    rootId = r.body.bottle.id;
  });

  it("CHAOS: rejects a tampered replay (score edited)", async () => {
    const cfg = { levelSeed: hashString(`root-${today()}-${Math.floor(now.getTime() / 3_600_000)}`), tide: tideForDay(today()), placements: [] };
    const { replay, result } = finishedRun(cfg, 8);
    const r = await call("/bottles", dev.b, { method: "POST", body: { parentId: null, replay, result: { ...result, score: result.score + 5000 }, placement: { kind: "net", ...spotFor(cfg) }, note: "" } });
    expect(r.status).toBe(422);
    expect(r.body.reason).toMatch(/re-simulation/);
  });

  it("CHAOS: rejects a tampered replay (inputs edited, result recomputed by a cheater)", async () => {
    const cfg = { levelSeed: hashString(`root-${today()}-${Math.floor(now.getTime() / 3_600_000)}`), tide: tideForDay(today()), placements: [] };
    const { replay, result } = finishedRun(cfg, 9);
    const inputs = decodeInputs(replay);
    const rec = new ReplayRecorder(cfg);
    inputs.forEach((v, i) => rec.record(i > 100 && i < 400 ? 0 : v));
    const r = await call("/bottles", dev.b, { method: "POST", body: { parentId: null, replay: rec.finish(), result, placement: { kind: "net", ...spotFor(cfg) }, note: "" } });
    expect(r.status).toBe(422);
  });

  it("rejects an unknown root seed and a malformed replay", async () => {
    const cfg = { levelSeed: 12345, tide: tideForDay(today()), placements: [] };
    const { replay, result } = finishedRun(cfg);
    expect((await call("/bottles", dev.b, { method: "POST", body: { parentId: null, replay, result, placement: { kind: "net", tx: 5, ty: 5 } } })).body.reason).toBe("unknown root seed");
    expect((await call("/bottles", dev.b, { method: "POST", body: { parentId: null, replay: { v: 1 }, result, placement: { kind: "net", tx: 5, ty: 5 } } })).status).toBe(422);
  });

  it("lets another player catch it (with ghost replay) but never the sealer", async () => {
    expect((await call("/bottles/catch", dev.a, { method: "POST", body: {} })).body.bottle).toBeNull();
    const r = await call("/bottles/catch", dev.b, { method: "POST", body: {} });
    expect(r.body.bottle.id).toBe(rootId);
    expect(r.body.bottle.replay.cfg.levelSeed).toBeTypeOf("number");
    expect(r.body.bottle.catches).toBe(1);
  });

  it("requires the child run to use the parent's level and placements", async () => {
    const parent = (await call("/bottles/catch", dev.b, { method: "POST", body: {} })).body.bottle; // already caught -> none left
    expect(parent).toBeNull();
    const [row] = await db.query.bottles.findMany({ where: (b, { eq }) => eq(b.id, rootId) });
    const cfg = { levelSeed: row!.levelSeed, tide: tideForDay(today()), placements: [] }; // missing the mine
    const { replay, result } = finishedRun(cfg, 3);
    const r = await call("/bottles", dev.b, { method: "POST", body: { parentId: rootId, replay, result, placement: { kind: "urchin", ...spotFor(cfg) } } });
    expect(r.body.reason).toBe("placements mismatch");
  });

  it("seals a child for a friend; only the link holder catches it first", async () => {
    const [row] = await db.query.bottles.findMany({ where: (b, { eq }) => eq(b.id, rootId) });
    const cfg = { levelSeed: row!.levelSeed, tide: tideForDay(today()), placements: expectedPlacements(row!) };
    const { replay, result } = finishedRun(cfg, 4);
    const r = await call("/bottles", dev.b, { method: "POST", body: { parentId: rootId, replay, result, placement: { kind: "mending", ...spotFor(cfg) }, note: "for you", forFriend: true } });
    expect(r.status).toBe(201);
    expect(r.body.bottle.depth).toBe(1);
    childId = r.body.bottle.id;
    const code = new URL(r.body.shareUrl).searchParams.get("b")!;
    // Random catches can't find the sealed bottle (C gets the root instead, D too)
    expect((await call("/bottles/catch", dev.c, { method: "POST", body: {} })).body.bottle.id).toBe(rootId);
    expect((await call("/bottles/catch", dev.d, { method: "POST", body: {} })).body.bottle.id).toBe(rootId);
    expect((await call(`/bottles/catch?share=${code}`, dev.b, { method: "POST", body: {} })).status).toBe(409);
    const friend = await call(`/bottles/catch?share=${code}`, dev.c, { method: "POST", body: {} });
    expect(friend.body.bottle.id).toBe(childId);
    expect(friend.body.bottle.note).toBe("for you");
    // Once the friend has caught it first, it drifts into the open ocean like any other bottle.
    const later = await call(`/bottles/catch?share=${code}`, dev.d, { method: "POST", body: {} });
    expect(later.body.bottle.id).toBe(childId);
    expect(later.body.bottle.catches).toBe(2);
  });

  it("walks ancestry with the recursive CTE", async () => {
    const r = await call(`/bottles/${childId}/ancestry`, dev.a);
    expect(r.body.chain.map((x: { id: string }) => x.id)).toEqual([childId, rootId]);
    expect((await call(`/bottles/${rootId}/ancestry`, dev.a)).body.descendants).toBe(1);
  });

  it("serves leaderboards", async () => {
    const r = await call("/leaderboards", null);
    expect(r.body.caught[0].id).toBe(rootId);
    expect(r.body.caught[0].value).toBe(3);
    expect(r.body.tideScores.length).toBeGreaterThan(0);
  });

  it("washes uncaught bottles ashore after 72h via the daily cron", async () => {
    expect((await call("/cron/daily", null)).status).toBe(401);
    // Seal an uncaught bottle, then jump 73h.
    const cfg = { levelSeed: hashString(`root-${today()}-${Math.floor(now.getTime() / 3_600_000)}`), tide: tideForDay(today()), placements: [] };
    const { replay, result } = finishedRun(cfg, 11);
    const lonely = (await call("/bottles", dev.d, { method: "POST", body: { parentId: null, replay, result, placement: { kind: "urchin", ...spotFor(cfg) } } })).body.bottle.id;
    now = new Date(now.getTime() + 73 * 3600_000);
    const r = await call("/cron/daily", null, { headers: { authorization: "Bearer cron-test" } });
    expect(r.body.washedAshore).toBeGreaterThanOrEqual(1);
    const [row] = await db.query.bottles.findMany({ where: (b, { eq }) => eq(b.id, lonely) });
    expect(row!.status).toBe("ashore");
    const [kept] = await db.query.bottles.findMany({ where: (b, { eq }) => eq(b.id, rootId) });
    expect(kept!.status).toBe("drifting"); // caught bottles stay in the chain
  });
});

describe("purchases (Stripe test mode)", () => {
  const sign = (payload: string) => realStripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  let playerA = "";

  it("refuses live keys outright", () => {
    expect(() => assertTestKey("sk_live_abc")).toThrow(/test mode only/);
    expect(assertTestKey("sk_test_abc")).toBe("sk_test_abc");
  });

  it("creates a checkout session tagged with the player", async () => {
    const r = await call("/pay/checkout", dev.a, { method: "POST", body: { sku: "supporter" } });
    expect(r.body.url).toContain("checkout.stripe.com");
    playerA = (await call("/auth/me", dev.a)).body.playerId;
  });

  it("rejects an unsigned or badly signed webhook", async () => {
    const payload = JSON.stringify({ id: "evt_x", type: "checkout.session.completed", livemode: false, data: { object: {} } });
    expect((await call("/pay/webhook", null, { method: "POST", body: payload })).status).toBe(400);
    expect((await call("/pay/webhook", null, { method: "POST", body: payload, headers: { "stripe-signature": "t=1,v1=deadbeef" } })).status).toBe(400);
  });

  it("CHAOS: the same webhook delivered 5 times grants the entitlement exactly once", async () => {
    const payload = JSON.stringify({ id: "evt_test_supporter_1", object: "event", type: "checkout.session.completed", livemode: false,
      data: { object: { id: "cs_test_1", object: "checkout.session", payment_status: "paid", metadata: { playerId: playerA, sku: "supporter" } } } });
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await call("/pay/webhook", null, { method: "POST", body: payload, headers: { "stripe-signature": sign(payload) } })).body);
    expect(results.filter((r) => r.granted).length).toBe(1);
    expect(results.filter((r) => r.duplicate).length).toBe(4);
    const rows = await db.query.entitlements.findMany({ where: (e, { eq }) => eq(e.playerId, playerA) });
    expect(rows.map((r) => r.sku)).toEqual(["supporter"]);
    expect((await call("/auth/me", dev.a)).body.adFree).toBe(true);
  });

  it("refuses live-mode events", async () => {
    const payload = JSON.stringify({ id: "evt_live", object: "event", type: "checkout.session.completed", livemode: true, data: { object: {} } });
    expect((await call("/pay/webhook", null, { method: "POST", body: payload, headers: { "stripe-signature": sign(payload) } })).status).toBe(400);
  });

  it("restores the purchase on a second device after magic-link sign-in", async () => {
    // Device A signs in first, attaching the email to the paying player.
    const linkA = (await call("/auth/magic", dev.a, { method: "POST", body: { email: "Sailor@Example.com" } })).body.devLink as string;
    expect((await app.request(new URL(linkA).pathname + new URL(linkA).search)).status).toBe(302);
    // A fresh device has nothing...
    const fresh = crypto.randomUUID();
    expect((await call("/auth/me", fresh)).body.adFree).toBe(false);
    // ...until it signs in with the same email.
    const linkB = (await call("/auth/magic", fresh, { method: "POST", body: { email: "sailor@example.com" } })).body.devLink as string;
    await app.request(new URL(linkB).pathname + new URL(linkB).search);
    const me = (await call("/auth/me", fresh)).body;
    expect(me.adFree).toBe(true);
    expect(me.playerId).toBe(playerA);
    // Links are single-use.
    const again = await app.request(new URL(linkB).pathname + new URL(linkB).search);
    expect(again.headers.get("location")).toContain("expired");
  });
});

import { bearer } from "../src/cron.js";
import { test as t2, expect as e2 } from "vitest";
t2("bearer reads Authorization directly or from x-vercel-sc-headers", () => {
  e2(bearer(new Headers({ authorization: "Bearer abc " }))).toBe("abc");
  e2(bearer(new Headers({ "x-vercel-sc-headers": JSON.stringify({ Authorization: "Bearer xyz" }) }))).toBe("xyz");
  e2(bearer(new Headers({ "x-vercel-sc-headers": "nope" }))).toBeUndefined();
  e2(bearer(new Headers())).toBeUndefined();
});
t2("bearer prefers x-cron-secret", () => {
  e2(bearer(new Headers({ "x-cron-secret": " s3 ", authorization: "Bearer other" }))).toBe("s3");
});
