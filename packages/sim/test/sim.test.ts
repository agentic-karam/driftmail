import { describe, expect, it } from "vitest";
import { createSim, step, encodeInput, resultOf, IN_REVIVE, MAX_TICKS } from "../src/sim.js";
import { simulateReplay, ReplayRecorder, validateReplayShape, decodeInputs } from "../src/replay.js";
import { rleDecode, rleEncode, b64Decode, b64Encode } from "../src/codec.js";
import { generateLevel, COLS, ROWS } from "../src/level.js";
import { botReplay } from "../src/bot.js";
import { tideForDay, TIDES } from "../src/tide.js";
import { Prng } from "../src/prng.js";
import { parityLines, configsFor } from "./parity-core.js";

const MASTER = Number(process.env.SIM_MASTER_SEED ?? 0xd21f7) >>> 0;

describe("prng", () => {
  it("is reproducible", () => {
    const a = new Prng(42), b = new Prng(42);
    for (let i = 0; i < 1000; i++) expect(a.nextU32()).toBe(b.nextU32());
  });
  it("matches a golden sequence (guards against accidental algorithm changes)", () => {
    const r = new Prng(1);
    expect([r.nextU32(), r.nextU32(), r.nextU32()]).toMatchSnapshot();
  });
});

describe("codec", () => {
  it("round-trips arbitrary bytes", () => {
    const rng = new Prng(7);
    for (let n = 0; n < 200; n++) {
      const bytes = Uint8Array.from({ length: rng.int(3000) }, () => (rng.chance(200) ? 0 : rng.int(256)));
      expect(Array.from(rleDecode(b64Decode(b64Encode(rleEncode(bytes))), 1e6))).toEqual(Array.from(bytes));
    }
  });
  it("rejects oversized streams", () => {
    expect(() => rleDecode(rleEncode(new Uint8Array(100)), 50)).toThrow();
  });
});

describe("level generation", () => {
  it("is deterministic and geometry ignores the tide", () => {
    const a = generateLevel(123, "calm");
    const b = generateLevel(123, "swarm");
    expect(Array.from(a.solid)).toEqual(Array.from(b.solid));
    expect(b.enemies.length).toBeGreaterThan(a.enemies.length);
    expect(generateLevel(123, "fog")).toEqual(generateLevel(123, "fog"));
    expect(a.solid.length).toBe(COLS * ROWS);
  });
  it("drops placements on rock or next to the start", () => {
    const l = generateLevel(5, "calm");
    const bad = [{ kind: "mine" as const, tx: 0, ty: 0 }, { kind: "urchin" as const, tx: l.start.tx, ty: l.start.ty }];
    expect(generateLevel(5, "calm", bad).placements).toEqual([]);
  });
});

describe("tide", () => {
  it("never repeats two days in a row and covers every tide", () => {
    const seen = new Set<string>();
    for (let d = 20000; d < 20400; d++) {
      expect(tideForDay(d)).not.toBe(tideForDay(d - 1));
      seen.add(tideForDay(d));
    }
    expect(seen.size).toBe(TIDES.length);
  });
});

describe("replays", () => {
  it("1,000 random seeds replay identically (record vs re-simulate, and twice over)", () => {
    const configs = configsFor(MASTER, 1000);
    let finished = 0;
    for (const { cfg, bot } of configs) {
      const replay = botReplay(cfg, bot, 2400);
      const a = simulateReplay(replay);
      const b = simulateReplay(JSON.parse(JSON.stringify(replay)));
      expect(b).toEqual(a);
      if (a.outcome !== "running") finished++;
    }
    expect(finished).toBeGreaterThan(0);
  });
  it("parity lines are stable", () => {
    expect(parityLines(MASTER, 50)).toEqual(parityLines(MASTER, 50));
  });
  it("detects tampering: a flipped input changes the hash", () => {
    const cfg = configsFor(99, 1)[0]!.cfg;
    const replay = botReplay(cfg, 1, 1200);
    const inputs = decodeInputs(replay);
    const honest = simulateReplay(replay);
    const rec = new ReplayRecorder(cfg);
    inputs.forEach((v, i) => rec.record(i === 300 ? (v ^ 0x1f) | 32 : v));
    expect(simulateReplay(rec.finish()).hash).not.toBe(honest.hash);
  });
  it("allows at most one revive", () => {
    const sim = createSim({ levelSeed: 1, tide: "calm", placements: [] });
    sim.outcome = "downed";
    step(sim, IN_REVIVE);
    expect(sim.outcome).toBe("running");
    sim.outcome = "downed";
    step(sim, IN_REVIVE);
    expect(sim.outcome).toBe("wrecked");
  });
  it("ends with the tide after 4 minutes if idle", () => {
    const sim = createSim({ levelSeed: 3, tide: "calm", placements: [] });
    sim.enemies = []; sim.traps = [];
    for (let i = 0; i < MAX_TICKS + 5; i++) step(sim, encodeInput(0, false));
    expect(resultOf(sim).outcome).toBe("tide");
  });
  it("validates replay shape", () => {
    expect(validateReplayShape({ v: 1, cfg: { levelSeed: 1, tide: "calm", placements: [] }, inputs: "" })).toBe(true);
    expect(validateReplayShape({ v: 1, cfg: { levelSeed: -1, tide: "calm", placements: [] }, inputs: "" })).toBe(false);
    expect(validateReplayShape({ v: 1, cfg: { levelSeed: 1, tide: "lava", placements: [] }, inputs: "" })).toBe(false);
  });
});
