// Bundles the Hono API (and the workspace TS packages it imports) into one ESM file Vercel's
// Node runtime can load. Workspace packages export raw .ts, which Node cannot import at runtime.
import { build } from "esbuild";
await build({
  entryPoints: ["apps/api/src/prod.ts"],
  outfile: "apps/api/dist/server.mjs",
  bundle: true, platform: "node", format: "esm", target: "node20", sourcemap: true,
  external: ["@electric-sql/pglite", "drizzle-orm/pglite", "drizzle-orm/pglite/*"], // dev/test only, never loaded in prod
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});
