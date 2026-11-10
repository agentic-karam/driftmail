export interface Settings {
  theme: "dark" | "light";
  reducedMotion: boolean;
  lowFx: boolean;
  music: number;
  effects: number;
  ui: number;
  muted: boolean;
  haptics: boolean;
  skin: string;
}
const KEY = "driftmail.settings.v1";
const prefersReduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const defaults = (): Settings => ({
  theme: "dark", reducedMotion: prefersReduced(), lowFx: false,
  music: 0.6, effects: 0.8, ui: 0.6, muted: false, haptics: true, skin: "default",
});
let current: Settings = load();
const listeners = new Set<(s: Settings) => void>();

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...defaults(), ...(JSON.parse(raw) as Partial<Settings>) } : defaults();
  } catch {
    return defaults();
  }
}
export function getSettings(): Settings {
  return current;
}
export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode */ }
  applyDocumentSettings();
  listeners.forEach((l) => l(current));
}
export function onSettings(l: (s: Settings) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function applyDocumentSettings(): void {
  const root = document.documentElement;
  root.dataset.theme = current.theme;
  root.toggleAttribute("data-reduced-motion", current.reducedMotion);
  root.toggleAttribute("data-lowfx", current.lowFx || detectSlowBlur());
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", current.theme === "dark" ? "#06121F" : "#E8F4FA");
}
/** Low-end heuristic: few cores or low memory, where backdrop blur tanks frame rate. */
function detectSlowBlur(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.hardwareConcurrency ?? 8) <= 4 && (nav.deviceMemory ?? 8) <= 3;
}
export function haptic(pattern: number | number[]): void {
  if (current.haptics && "vibrate" in navigator) navigator.vibrate(pattern);
}
