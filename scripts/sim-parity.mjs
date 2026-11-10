// Phase 2 acceptance: 1,000 random seeds must replay identically in Node and in a headless browser.
// Usage: node scripts/sim-parity.mjs [count] [browser=chromium|firefox|webkit]
import { build } from "esbuild";
import { chromium, firefox, webkit } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";

const count = Number(process.argv[2] ?? 1000);
const browserName = process.argv[3] ?? "chromium";
const master = Number(process.env.SIM_MASTER_SEED ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
console.log(`master seed ${master}, ${count} seeds, ${browserName}`);

mkdirSync(".parity", { recursive: true });
const common = { entryPoints: ["packages/sim/test/parity-core.ts"], bundle: true, target: "es2020", logLevel: "error" };
await build({ ...common, format: "esm", platform: "node", outfile: ".parity/node.mjs" });
const iife = await build({ ...common, format: "iife", globalName: "Parity", platform: "browser", write: false });

const nodeMod = await import(pathToFileURL(".parity/node.mjs").href);
const t0 = Date.now();
const nodeLines = nodeMod.parityLines(master, count);
console.log(`node: ${Date.now() - t0} ms`);

const browser = await { chromium, firefox, webkit }[browserName].launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><title>parity</title>");
await page.addScriptTag({ content: iife.outputFiles[0].text });
const t1 = Date.now();
const browserLines = await page.evaluate(([m, n]) => globalThis.Parity.parityLines(m, n), [master, count]);
console.log(`${browserName}: ${Date.now() - t1} ms (${await browser.version()})`);
await browser.close();

let mismatches = 0;
for (let i = 0; i < count; i++) if (nodeLines[i] !== browserLines[i]) {
  if (mismatches++ < 5) console.error(`seed #${i}: node ${nodeLines[i]} vs browser ${browserLines[i]}`);
}
writeFileSync(`.parity/report-${browserName}.json`, JSON.stringify({ master, count, mismatches, sample: nodeLines.slice(0, 5) }, null, 2));
const outcomes = nodeLines.reduce((m, l) => ((m[l.split(":")[1]] = (m[l.split(":")[1]] ?? 0) + 1), m), {});
console.log("outcomes", outcomes);
if (mismatches || browserLines.length !== count) { console.error(`FAIL: ${mismatches} mismatches`); process.exit(1); }
console.log(`PASS: ${count}/${count} identical in Node and ${browserName}`);
