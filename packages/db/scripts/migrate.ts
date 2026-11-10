/**
 * Applies checked-in migrations to DATABASE_URL. Each migration runs inside a transaction
 * (Postgres DDL is transactional), so a crash mid-way rolls back cleanly and a re-run resumes.
 */
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { fileURLToPath } from "node:url";

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is not set"); process.exit(1); }
neonConfig.webSocketConstructor = globalThis.WebSocket;
const pool = new Pool({ connectionString: url });
const t0 = Date.now();
await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
console.log(`migrations applied in ${Date.now() - t0} ms`);
await pool.end();
