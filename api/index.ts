// Vercel serverless entry: every /api/* request is rewritten here and routed by Hono.
// The API is pre-bundled to apps/api/dist/server.mjs by scripts/bundle-api.mjs during the build.
import { handle } from "@hono/node-server/vercel";
// @ts-expect-error built artefact, typed via apps/api/src/prod.ts
import { app } from "../apps/api/dist/server.mjs";

export const config = { api: { bodyParser: false } }; // keep the raw body for Stripe signatures
export default handle(app);
