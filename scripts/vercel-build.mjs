// Vercel build: migrate this deployment's database (Neon branch on previews), then build the web app.
// Migrations are transactional, so a re-deploy after a failed or interrupted run simply resumes.
import { execSync } from "node:child_process";
const run = (cmd) => execSync(cmd, { stdio: "inherit" });
if (process.env.DATABASE_URL) run("npm run db:migrate -w @driftmail/db");
else console.warn("DATABASE_URL not set: skipping migrations (static-only build)");
run("node scripts/bundle-api.mjs");
run("npm run build -w @driftmail/web");
