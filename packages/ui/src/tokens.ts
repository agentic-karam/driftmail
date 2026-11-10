/**
 * Driftmail design tokens. Palette: "Deep-sea bioluminescence".
 * Navy abyss backgrounds, one bioluminescent cyan accent, one seafoam success colour.
 * Every UI surface consumes these through CSS variables (see css.ts).
 */
export const palette = {
  abyss950: "#030A14",
  abyss900: "#06121F",
  abyss800: "#0B1E33",
  abyss700: "#12304D",
  tide500: "#2A6F97",
  foam50: "#F2FBFF",
  foam200: "#C9E6F2",
  foam400: "#8DB3C7",
  accent: "#3CE7F0", // bioluminescent cyan, primary accent
  accentDeep: "#0FA3B1",
  success: "#5EF2A6", // seafoam, the single success colour
  warn: "#FFB547",
  danger: "#FF6B6B",
} as const;

export type ThemeName = "dark" | "light";

export interface Theme {
  bg: string;
  bgElevated: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  success: string;
  danger: string;
  warn: string;
  glassFill: string;
  glassFillSolid: string;
  glassStroke: string;
  hairlineStart: string;
  hairlineMid: string;
  hairlineEnd: string;
  shadowColor: string;
  insetHighlight: string;
}

export const themes: Record<ThemeName, Theme> = {
  dark: {
    bg: palette.abyss900,
    bgElevated: palette.abyss800,
    text: palette.foam50,
    textMuted: palette.foam200, // 12.9:1 on abyss900, AA everywhere incl. glass
    accent: palette.accent,
    accentText: palette.abyss950,
    success: palette.success,
    danger: palette.danger,
    warn: palette.warn,
    glassFill: "rgba(255,255,255,0.05)",
    glassFillSolid: "rgba(14,36,58,0.94)",
    glassStroke: "rgba(255,255,255,0.08)",
    hairlineStart: "rgba(255,255,255,0.55)",
    hairlineMid: "rgba(255,255,255,0.06)",
    hairlineEnd: "rgba(60,231,240,0.55)",
    shadowColor: "rgba(0,0,0,0.55)",
    insetHighlight: "rgba(255,255,255,0.12)",
  },
  light: {
    bg: "#E8F4FA",
    bgElevated: "#F6FBFE",
    text: "#06121F",
    textMuted: "#2B4A60", // 8.6:1 on #E8F4FA
    accent: "#0A7F8C", // darker cyan for AA on light glass
    accentText: "#FFFFFF",
    success: "#0B7A4B",
    danger: "#B3261E",
    warn: "#8A5A00",
    glassFill: "rgba(255,255,255,0.55)",
    glassFillSolid: "rgba(246,251,254,0.97)",
    glassStroke: "rgba(6,18,31,0.08)",
    hairlineStart: "rgba(255,255,255,0.95)",
    hairlineMid: "rgba(6,18,31,0.05)",
    hairlineEnd: "rgba(10,127,140,0.45)",
    shadowColor: "rgba(16,48,77,0.18)",
    insetHighlight: "rgba(255,255,255,0.8)",
  },
};

export const radii = { xs: 6, sm: 10, md: 16, lg: 24, xl: 32, pill: 999 } as const;
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 } as const;
export const blur = { sm: 16, md: 20, lg: 24 } as const; // spec: 16-24px, UI overlays only
export const glow = {
  soft: "0 0 16px",
  medium: "0 0 28px",
  strong: "0 0 48px",
} as const;
export const shadow = {
  // deep soft drop + faint 1px ring + inset top highlight
  raised: (t: Theme) =>
    `0 18px 48px -12px ${t.shadowColor}, 0 0 0 1px ${t.glassStroke}, inset 0 1px 0 ${t.insetHighlight}`,
  floating: (t: Theme) =>
    `0 30px 80px -20px ${t.shadowColor}, 0 0 0 1px ${t.glassStroke}, inset 0 1px 0 ${t.insetHighlight}`,
};
export const motion = {
  duration: { instant: 90, fast: 150, base: 220, slow: 300, reveal: 600, uncork: 1400 },
  easing: {
    standard: "cubic-bezier(0.2, 0, 0, 1)",
    emphasized: "cubic-bezier(0.05, 0.7, 0.1, 1)",
    exit: "cubic-bezier(0.3, 0, 1, 1)",
  },
  spring: {
    gentle: { stiffness: 170, damping: 26, mass: 1 },
    snappy: { stiffness: 380, damping: 30, mass: 1 },
    bouncy: { stiffness: 260, damping: 14, mass: 1 },
  },
} as const;
export const font = {
  family: '"InterVariable", "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  numeric: "tabular-nums",
  scale: { xs: 12, sm: 14, md: 16, lg: 20, xl: 28, xxl: 40, hero: 64 },
} as const;
