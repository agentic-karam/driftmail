import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createNeonDb, createPgliteDb, type Db } from "@driftmail/db";
import type { Env } from "./deps.js";

const env = process.env as Env;
// Local dev uses Neon when DATABASE_URL is set, otherwise an in-memory PGlite database.
const dbp: Promise<Db> = env.DATABASE_URL ? createNeonDb(env.DATABASE_URL) : createPgliteDb();
const app = createApp({ db: () => dbp, now: () => new Date(), env: { CRON_SECRET: "dev", ...env } });
const logged = env.API_LOG ? async (req: Request): Promise<Response> => {
  const t = Date.now(); const len = req.headers.get("content-length") ?? "-";
  console.log(`[api] -> ${req.method} ${new URL(req.url).pathname} body=${len}`);
  const res = await app.fetch(req);
  console.log(`[api] <- ${req.method} ${new URL(req.url).pathname} ${res.status} ${Date.now() - t}ms`);
  return res;
} : app.fetch;
serve({ fetch: logged, port: 8787 });
console.log(`api on http://localhost:8787/api/health (${env.DATABASE_URL ? "neon" : "pglite"})`);
