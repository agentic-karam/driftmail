/* eslint-disable @typescript-eslint/no-explicit-any -- ad-hoc smoke script reading untyped JSON */
/**
 * Deployed-API smoke + chaos check (run with: npx tsx scripts/prod-smoke.ts <base-url>).
 * Device A seals a root bottle from a bot-played, server-verifiable replay; a tampered copy must be
 * rejected; device B must catch A's bottle with its note and ghost replay.
 */
import { randomUUID } from "node:crypto";
import { botReplay, simulateReplay, tideForDay, utcDay, hashString, generateLevel, type SimConfig } from "@driftmail/sim";

const base = (process.argv[2] ?? "https://driftmail-five.vercel.app").replace(/\/$/, "");
const call = async (path: string, device: string, body: unknown) => {
  const r = await fetch(`${base}/api${path}`, { method: "POST", headers: { "content-type": "application/json", "x-device-id": device }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
const spotFor = (cfg: SimConfig) => {
  const l = generateLevel(cfg.levelSeed, cfg.tide);
  for (let y = 2; y < l.rows; y++) for (let x = 2; x < l.cols; x++)
    if (!l.solid[y * l.cols + x] && Math.abs(x - l.start.tx) + Math.abs(y - l.start.ty) > 6) return { tx: x, ty: y };
  throw new Error("no spot");
};
const now = Date.now(), day = utcDay(now), hour = Math.floor(now / 3_600_000);
const cfg: SimConfig = { levelSeed: hashString(`root-${day}-${hour}`), tide: tideForDay(day), placements: [] };
const replay = botReplay(cfg, 42, 15_000);
const result = simulateReplay(replay);
const A = randomUUID(), B = randomUUID();
const note = `smoke ${new Date().toISOString().slice(11, 19)}`;
let ok = true;
const check = (label: string, pass: boolean, detail = "") => { console.log(`${pass ? "PASS" : "FAIL"} ${label}${detail ? `: ${detail}` : ""}`); ok &&= pass; };

const tampered = await call("/bottles", A, { parentId: null, replay, result: { ...result, score: result.score + 5000 }, placement: { kind: "mine", ...spotFor(cfg) }, note: "cheat" });
check("tampered replay rejected", tampered.status === 422, `${tampered.status} ${tampered.body.reason ?? tampered.body.error}`);
const sealed = await call("/bottles", A, { parentId: null, replay, result, placement: { kind: "mine", ...spotFor(cfg) }, note, forFriend: false });
check("device A seals a root bottle", sealed.status === 201, `${sealed.status} score=${result.score} outcome=${result.outcome} ${sealed.body.error ?? ""}`);
let caught: Record<string, any> | null = null;
for (let i = 0; i < 5 && !caught; i++) {
  const r = await call("/bottles/catch", B, {});
  if (r.body.bottle?.note === note) caught = r.body.bottle;
  else if (!r.body.bottle) break;
}
check("device B catches it with A's note", Boolean(caught), caught ? `id=${caught.id} depth=${caught.depth}` : "not found");
process.exit(ok ? 0 : 1);
