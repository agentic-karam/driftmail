/** Web builds call the same origin. Native (Capacitor) builds call the deployed API at VITE_API_BASE. */
export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") ?? "";
export const apiUrl = (path: string) => `${API_BASE}/api${path}`;
