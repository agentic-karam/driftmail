// Phase 9 load test: 200 concurrent virtual users hammering bottle submission (with server re-sim)
// plus catches. Usage: BASE_URL=https://<preview>.vercel.app node scripts/loadtest.mjs [connections] [seconds]
import autocannon from "autocannon";
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";

const base = process.env.BASE_URL ?? "http://localhost:8787";
const connections = Number(process.argv[2] ?? 200);
const duration = Number(process.argv[3] ?? 30);
mkdirSync(".load", { recursive: true });
await build({ entryPoints: ["packages/sim/src/index.ts"], bundle: true, format: "esm", platform: "node", outfile: ".load/sim.mjs", logLevel: "error" });
const sim = await import(pathToFileURL(".load/sim.mjs").href);

// One honest, finished root run for this hour (the server accepts root seeds for the last 2h).
const now = Date.now(), day = sim.utcDay(now);
const cfg = { levelSeed: sim.hashString(`root-${day}-${Math.floor(now / 3_600_000)}`), tide: sim.tideForDay(day), placements: [] };
const replay = sim.botReplay(cfg, 42, 15_000);
const result = sim.simulateReplay(replay);
const lvl = sim.generateLevel(cfg.levelSeed, cfg.tide);
let spot = null;
for (let y = 2; y < lvl.rows && !spot; y++) for (let x = 2; x < lvl.cols && !spot; x++)
  if (!lvl.solid[y * lvl.cols + x] && Math.abs(x - lvl.start.tx) + Math.abs(y - lvl.start.ty) > 6) spot = { tx: x, ty: y };
const sealBody = JSON.stringify({ parentId: null, replay, result, placement: { kind: "urchin", ...spot }, note: "load test", forFriend: false });
console.log(`replay: ${result.ticks} ticks, ${replay.inputs.length} chars encoded, outcome ${result.outcome}`);

const devices = Array.from({ length: connections }, () => randomUUID());
let i = 0;
const instance = autocannon({
  url: base, connections, duration,
  requests: [{
    setupRequest: (req) => {
      const seal = (i++ % 4) !== 3; // 3 seals : 1 catch
      return { ...req, method: "POST", path: seal ? "/api/bottles" : "/api/bottles/catch",
        headers: { "content-type": "application/json", "x-device-id": devices[i % devices.length] }, body: seal ? sealBody : "{}" };
    },
  }],
});
autocannon.track(instance, { renderProgressBar: false });
instance.on("done", (r) => {
  const summary = {
    base, connections, duration, requests: r.requests.total, rps: r.requests.average,
    latencyMs: { p50: r.latency.p50, p90: r.latency.p90, p99: r.latency.p99, max: r.latency.max },
    non2xx: r.non2xx, errors: r.errors, timeouts: r.timeouts, statusCodes: r.statusCodeStats,
  };
  writeFileSync(".load/summary.json", JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
});
