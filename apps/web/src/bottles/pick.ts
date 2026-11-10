import { apiUrl } from "../apiBase.js";
import type { BottleSource } from "./types.js";
import { LocalBottleSource } from "./local.js";

/** Uses the online ocean when the API answers, otherwise the offline practice chain. */
export async function pickSource(): Promise<BottleSource> {
  if (!navigator.onLine) return new LocalBottleSource();
  try {
    const r = await fetch(apiUrl("/health"), { signal: AbortSignal.timeout(2500) });
    if (!r.ok) throw new Error(String(r.status));
    const { ApiBottleSource } = await import("./api.js");
    return new ApiBottleSource();
  } catch {
    return new LocalBottleSource();
  }
}
