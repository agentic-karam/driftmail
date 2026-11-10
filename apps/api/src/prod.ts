import { createNeonDb, type Db } from "@driftmail/db";
import { createApp } from "./app.js";
import type { Env } from "./deps.js";

const env = process.env as Env;
let dbp: Promise<Db> | null = null;
const db = () => {
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  return (dbp ??= createNeonDb(env.DATABASE_URL));
};

async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.EMAIL_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM ?? "Driftmail <onboarding@resend.dev>", to, subject, html }),
  });
  if (!r.ok) throw new Error(`email failed: ${r.status}`);
}

export const app = createApp({ db, now: () => new Date(), env, ...(env.EMAIL_API_KEY ? { sendEmail } : {}) });
