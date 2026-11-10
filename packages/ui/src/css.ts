import { blur, font, glow, motion, radii, shadow, space, themes, type Theme, type ThemeName } from "./tokens.js";

function themeVars(t: Theme): string {
  return [
    `--dm-bg:${t.bg}`, `--dm-bg-elevated:${t.bgElevated}`, `--dm-text:${t.text}`,
    `--dm-text-muted:${t.textMuted}`, `--dm-accent:${t.accent}`, `--dm-accent-text:${t.accentText}`,
    `--dm-success:${t.success}`, `--dm-danger:${t.danger}`, `--dm-warn:${t.warn}`,
    `--dm-glass-fill:${t.glassFill}`, `--dm-glass-fill-solid:${t.glassFillSolid}`,
    `--dm-glass-stroke:${t.glassStroke}`, `--dm-hairline:linear-gradient(135deg,${t.hairlineStart} 0%,${t.hairlineMid} 45%,${t.hairlineMid} 55%,${t.hairlineEnd} 100%)`,
    `--dm-shadow-raised:${shadow.raised(t)}`, `--dm-shadow-floating:${shadow.floating(t)}`,
  ].join(";");
}

/** Generates the global token stylesheet. Theme is selected by [data-theme] on <html>. */
export function tokensCss(): string {
  const shared = [
    ...Object.entries(radii).map(([k, v]) => `--dm-radius-${k}:${v}px`),
    ...Object.entries(space).map(([k, v]) => `--dm-space-${k}:${v}px`),
    ...Object.entries(blur).map(([k, v]) => `--dm-blur-${k}:${v}px`),
    ...Object.entries(glow).map(([k, v]) => `--dm-glow-${k}:${v}`),
    ...Object.entries(motion.duration).map(([k, v]) => `--dm-dur-${k}:${v}ms`),
    ...Object.entries(motion.easing).map(([k, v]) => `--dm-ease-${k}:${v}`),
    `--dm-font:${font.family}`,
  ].join(";");
  const t = (n: ThemeName) => themeVars(themes[n]);
  return `:root{${shared};${t("dark")}}
:root[data-theme="light"]{${t("light")}}
@media (prefers-reduced-motion: reduce){:root{--dm-dur-fast:0ms;--dm-dur-base:0ms;--dm-dur-slow:0ms;--dm-dur-reveal:0ms}}`;
}
