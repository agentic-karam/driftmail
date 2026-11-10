// Vercel serverless entry: every /api/* request is rewritten here and routed by Hono.
import { handle } from "@hono/node-server/vercel";
import { app } from "../apps/api/src/prod.js";

export const config = { api: { bodyParser: false } }; // keep the raw body for Stripe signatures
export default handle(app);
