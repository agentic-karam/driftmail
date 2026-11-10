import { Prng } from "../src/prng.js";
import { TIDES, type TideId } from "../src/tide.js";
import { PLACEMENT_KINDS } from "../src/content.js";
import { botReplay } from "../src/bot.js";
import { simulateReplay } from "../src/replay.js";
import type { SimConfig } from "../src/sim.js";

/** Builds N configs from a master seed, identically on any engine. */
export function configsFor(master: number, n: number): { cfg: SimConfig; bot: number }[] {
  const rng = new Prng(master);
  const out: { cfg: SimConfig; bot: number }[] = [];
  for (let i = 0; i < n; i++) {
    const placements = Array.from({ length: rng.int(4) }, () => ({
      kind: PLACEMENT_KINDS[rng.int(PLACEMENT_KINDS.length)]!,
      tx: rng.range(1, 26),
      ty: rng.range(1, 42),
    }));
    out.push({ cfg: { levelSeed: rng.nextU32(), tide: TIDES[rng.int(TIDES.length)] as TideId, placements }, bot: rng.nextU32() });
  }
  return out;
}

/** Records a bot replay for each config and re-simulates it. Returns one line per seed. */
export function parityLines(master: number, n: number, maxTicks = 2400): string[] {
  return configsFor(master, n).map(({ cfg, bot }) => {
    const replay = botReplay(cfg, bot, maxTicks);
    const r = simulateReplay(replay);
    return `${cfg.levelSeed}:${r.outcome}:${r.ticks}:${r.score}:${r.hash}`;
  });
}
