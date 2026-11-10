// Fails CI when the eagerly-loaded web bundle exceeds 400 KB gzipped.
// Phaser is loaded lazily when a run starts, so it is not part of the initial page.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
const dist = "apps/web/dist";
const html = readFileSync(join(dist, "index.html"), "utf8");
const eager = [...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
let total = gzipSync(html).length;
for (const f of eager) total += gzipSync(readFileSync(join(dist, f))).length;
const kb = (total / 1024).toFixed(1);
console.log(`initial page: ${kb} KB gzip (${eager.length} eager assets)`);
if (total > 400 * 1024) { console.error("Over the 400 KB budget"); process.exit(1); }
void readdirSync; void statSync;
