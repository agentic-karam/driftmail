import type { Db } from "@driftmail/db";

export interface Env {
  NODE_ENV?: string;
  VERCEL_ENV?: string;
  PUBLIC_URL?: string;
  DATABASE_URL?: string;
  CRON_SECRET?: string; API_LOG?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
}

export interface Deps {
  db: () => Promise<Db>;
  now: () => Date;
  env: Env;
  /** Injected so tests can stub Stripe and email. */
  stripe?: import("./payments.js").StripeLike;
  sendEmail?: (to: string, subject: string, html: string) => Promise<void>;
}

export const isProd = (env: Env) => env.VERCEL_ENV === "production";

/** The site origin links should point at: configured URL, else the browser's Origin header, else the request. */
export function publicOrigin(c: { req: { url: string; header(n: string): string | undefined } }, env: Env): string {
  if (env.PUBLIC_URL) return env.PUBLIC_URL.replace(/\/$/, "");
  const fwdHost = c.req.header("x-forwarded-host");
  if (fwdHost) return `${c.req.header("x-forwarded-proto") ?? "https"}://${fwdHost}`;
  const origin = c.req.header("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin)) return origin;
  return new URL(c.req.url).origin;
}
