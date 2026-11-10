import { Hono } from "hono";
import { SIM_VERSION } from "@driftmail/sim";

export const app = new Hono().basePath("/api");
app.get("/health", (c) => c.json({ ok: true, simVersion: SIM_VERSION }));
