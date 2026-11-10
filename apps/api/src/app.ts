import { Hono } from "hono";
import { cors } from "hono/cors";
import { SIM_VERSION, tideForDay, utcDay } from "@driftmail/sim";
import type { Deps } from "./deps.js";
import { bottleRoutes } from "./bottles.js";
import { leaderboardRoutes } from "./leaderboards.js";
import { cronRoutes } from "./cron.js";
import { authRoutes } from "./auth.js";
import { paymentRoutes } from "./payments.js";

export function createApp(deps: Deps) {
  const app = new Hono().basePath("/api");
  app.use("*", cors({ origin: (o) => o ?? "*", allowHeaders: ["content-type", "x-device-id"] }));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "internal error" }, 500);
  });
  app.get("/health", (c) => {
    const day = utcDay(deps.now().getTime());
    return c.json({ ok: true, simVersion: SIM_VERSION, day, tide: tideForDay(day), env: deps.env.VERCEL_ENV ?? "local" });
  });
  app.route("/bottles", bottleRoutes(deps));
  app.route("/leaderboards", leaderboardRoutes(deps));
  app.route("/cron", cronRoutes(deps));
  app.route("/auth", authRoutes(deps));
  app.route("/pay", paymentRoutes(deps));
  return app;
}
