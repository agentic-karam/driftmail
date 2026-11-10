import { apiUrl } from "../apiBase.js";
import type { Bottle, BottleSource, SealRequest } from "./types.js";
import { deviceId } from "../identity.js";

/** Online ocean backed by the Hono API (phase 4). */
export class ApiBottleSource implements BottleSource {
  readonly online = true;
  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const r = await fetch(apiUrl(path), { ...init, headers: { "content-type": "application/json", "x-device-id": deviceId(), ...(init.headers ?? {}) } });
    const body = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
    return body;
  }
  async catchBottle(opts: { shareCode?: string } = {}): Promise<Bottle | null> {
    const q = opts.shareCode ? `?share=${encodeURIComponent(opts.shareCode)}` : "";
    const { bottle } = await this.call<{ bottle: Bottle | null }>(`/bottles/catch${q}`, { method: "POST", body: "{}" });
    return bottle;
  }
  async seal(req: SealRequest): Promise<{ bottle: Bottle; shareUrl?: string }> {
    return this.call(`/bottles`, { method: "POST", body: JSON.stringify(req) });
  }
}
