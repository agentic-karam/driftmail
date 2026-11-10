import { Prng } from "./prng.js";
import { dirTo, TILE } from "./fixed.js";
import { createSim, encodeInput, isFinished, step, IN_REVIVE, type SimConfig } from "./sim.js";
import { ReplayRecorder, type Replay } from "./replay.js";

/**
 * Generates a plausible input stream for tests: random wandering mixed with steering toward
 * the cove, occasional dashes, and a revive. Deterministic in its own seed.
 */
export function botReplay(cfg: SimConfig, botSeed: number, maxTicks = 6000): Replay {
  const rng = new Prng(botSeed);
  const sim = createSim(cfg);
  const rec = new ReplayRecorder(cfg);
  let dir = rng.int(32);
  const cx = sim.level.cove.tx * TILE;
  const cy = sim.level.cove.ty * TILE;
  for (let t = 0; t < maxTicks && !isFinished(sim); t++) {
    let input: number;
    if (sim.outcome === "downed") input = rng.chance(20) ? IN_REVIVE : 0;
    else {
      if (t % 20 === 0) dir = rng.chance(150) ? dirTo(cx - sim.player.x, cy - sim.player.y) : rng.int(32);
      input = encodeInput(dir, !rng.chance(25), rng.chance(4));
    }
    rec.record(input);
    step(sim, input);
  }
  return rec.finish();
}
