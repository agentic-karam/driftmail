import { motion } from "@driftmail/ui";
import { getSettings } from "../settings.js";

type SpringCfg = { stiffness: number; damping: number; mass: number };

/** Samples a damped spring into a 0..1(+overshoot) curve, used to build WAAPI keyframes. */
export function springCurve(cfg: SpringCfg, frames = 60): { values: number[]; durationMs: number } {
  const { stiffness: k, damping: c, mass: m } = cfg;
  let x = 0, v = 0;
  const dt = 1 / 120;
  const values: number[] = [];
  let t = 0;
  for (; t < 3; t += dt) {
    const a = (-k * (x - 1) - c * v) / m;
    v += a * dt; x += v * dt;
    values.push(x);
    if (Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.001) break;
  }
  const stride = Math.max(1, Math.floor(values.length / frames));
  return { values: values.filter((_, i) => i % stride === 0).concat(1), durationMs: t * 1000 };
}

export function springIn(el: HTMLElement, opts: { from?: number; scaleFrom?: number; spring?: keyof typeof motion.spring; delay?: number } = {}): Animation | null {
  if (getSettings().reducedMotion) {
    return el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: "both", delay: opts.delay ?? 0 });
  }
  const { values, durationMs } = springCurve(motion.spring[opts.spring ?? "gentle"]);
  const from = opts.from ?? 16, s0 = opts.scaleFrom ?? 0.96;
  const frames = values.map((p, i) => ({
    opacity: Math.min(1, (i / values.length) * 3),
    transform: `translateY(${(1 - p) * from}px) scale(${s0 + (1 - s0) * p})`,
  }));
  return el.animate(frames, { duration: durationMs, fill: "both", delay: opts.delay ?? 0, easing: "linear" });
}
