import { apiUrl } from "./apiBase.js";
import { deviceId } from "./identity.js";

export interface Me { playerId: string; email: string | null; entitlements: string[]; adFree: boolean }
const KEY = "driftmail.me.v1";

export function cachedMe(): Me | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "null") as Me | null; } catch { return null; }
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(apiUrl(path), { ...init, headers: { "content-type": "application/json", "x-device-id": deviceId(), ...(init.headers ?? {}) } });
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}
export async function refreshMe(): Promise<Me | null> {
  try {
    const me = await api<Me>("/auth/me");
    localStorage.setItem(KEY, JSON.stringify(me));
    return me;
  } catch {
    return cachedMe();
  }
}
export const isAdFree = () => cachedMe()?.adFree === true;
export const owns = (sku: string) => cachedMe()?.entitlements.includes(sku) === true;
