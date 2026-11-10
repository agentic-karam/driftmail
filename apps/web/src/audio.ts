import type { TideId } from "@driftmail/sim";
import { getSettings, onSettings, type Settings } from "./settings.js";

/**
 * Fully generative audio (Web Audio API): no sample files, so every sound is original.
 *
 * Signal chain: voices -> bus (music / effects / ui) -> master -> glue compressor -> limiter -> out.
 * A shared stereo convolution reverb (impulse synthesised at boot) gives every sound the same
 * underwater "room", which is what makes procedural audio sound produced rather than beepy.
 *
 * Music is a slow, sparse generative piece in the Tide's mode: a warm filtered pad plus soft
 * mallet notes (FM bells) on a gentle pulse. There is no continuous noise bed: the old
 * brown-noise "waves" read as constant air hiss, so ocean texture now comes from occasional,
 * quiet wave swells instead.
 */
export type Sfx = "tap" | "chime" | "cork" | "swell" | "thud" | "shell" | "dash" | "pulse" | "trap" | "gift";

// Each Tide gets a mode (scale degrees in semitones) and a root, so every day sounds different.
const TIDE_MUSIC: Record<TideId, { root: number; scale: number[]; bpm: number }> = {
  calm: { root: 50, scale: [0, 2, 4, 7, 9], bpm: 64 }, // D major pentatonic
  drift: { root: 48, scale: [0, 2, 4, 7, 11], bpm: 70 }, // C lydian-ish
  fog: { root: 49, scale: [0, 3, 5, 7, 10], bpm: 58 }, // C# minor pentatonic
  mirrored: { root: 51, scale: [0, 2, 5, 7, 9], bpm: 66 },
  riptide: { root: 47, scale: [0, 2, 3, 7, 8], bpm: 78 }, // B, darker
  swarm: { root: 46, scale: [0, 3, 5, 6, 10], bpm: 74 },
};
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<"music" | "effects" | "ui", GainNode>;
  private reverb!: ConvolverNode;
  private reverbSend!: Record<"music" | "effects" | "ui", GainNode>;
  private noise!: AudioBuffer;
  private musicOn = false;
  private tide: TideId = "calm";
  private padVoices: { o: OscillatorNode[]; g: GainNode }[] = [];
  private padGain!: GainNode;
  private padFilter!: BiquadFilterNode;
  private dangerGain!: GainNode;
  private danger = 0;
  private nextNote = 0;
  private step = 0;
  private timer: number | null = null;
  private lastPlay = new Map<Sfx, number>();

  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor({ latencyHint: "interactive" });
    this.ctx = ctx;
    // Mastering: gentle glue compression then a brickwall-ish limiter so stacked sounds never clip.
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18; glue.knee.value = 12; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.25;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.1;
    this.master = ctx.createGain();
    this.master.connect(glue).connect(limit).connect(ctx.destination);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.8, 2.6);
    const verbOut = ctx.createGain(); verbOut.gain.value = 0.9;
    const verbHp = ctx.createBiquadFilter(); verbHp.type = "highpass"; verbHp.frequency.value = 180;
    const verbLp = ctx.createBiquadFilter(); verbLp.type = "lowpass"; verbLp.frequency.value = 5200;
    this.reverb.connect(verbHp).connect(verbLp).connect(verbOut).connect(this.master);
    const bus = (send: number) => {
      const g = ctx.createGain(); g.connect(this.master);
      const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(this.reverb);
      return [g, s] as const;
    };
    const [m, ms] = bus(0.55), [e, es] = bus(0.22), [u, us] = bus(0.12);
    this.buses = { music: m, effects: e, ui: u };
    this.reverbSend = { music: ms, effects: es, ui: us };
    // Pink-ish noise for transients only (never looped as a bed).
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
    this.apply(getSettings());
    onSettings((s) => this.apply(s));
    document.addEventListener("visibilitychange", () => this.fadeTo(document.hidden ? 0 : 1, 0.6));
    const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, 22050); b.connect(this.master); b.start(); // iOS unlock
  }

  /** Stereo exponentially-decaying, slightly modulated noise: a smooth, dark hall. */
  private impulse(secs: number, decay: number): AudioBuffer {
    const ctx = this.ctx as AudioContext;
    const len = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp += ((Math.random() * 2 - 1) - lp) * (0.6 - t * 0.45); // darker as it decays
        d[i] = lp * Math.pow(1 - t, decay) * (i < 200 ? i / 200 : 1);
      }
    }
    return buf;
  }

  private apply(s: Settings): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : 0.9, t, 0.05);
    this.buses.music.gain.setTargetAtTime(s.music * 0.55, t, 0.1);
    this.buses.effects.gain.setTargetAtTime(s.effects, t, 0.05);
    this.buses.ui.gain.setTargetAtTime(s.ui * 0.6, t, 0.05);
    this.reverbSend.music.gain.setTargetAtTime(0.55 * s.music, t, 0.1);
    this.reverbSend.effects.gain.setTargetAtTime(0.22 * s.effects, t, 0.05);
    this.reverbSend.ui.gain.setTargetAtTime(0.12 * s.ui, t, 0.05);
  }

  fadeTo(v: number, secs: number): void {
    if (!this.ctx) return;
    const muted = getSettings().muted;
    this.master.gain.setTargetAtTime(muted ? 0 : v * 0.9, this.ctx.currentTime, secs / 3);
  }

  // ---------------------------------------------------------------- music
  startMusic(tide: TideId): void {
    if (!this.ctx) return;
    if (this.musicOn) { this.setTide(tide); return; }
    const ctx = this.ctx;
    this.musicOn = true;
    this.tide = tide;
    this.padGain = ctx.createGain(); this.padGain.gain.value = 0;
    this.padFilter = ctx.createBiquadFilter(); this.padFilter.type = "lowpass"; this.padFilter.frequency.value = 700; this.padFilter.Q.value = 0.4;
    // Slow filter "breathing" so the pad feels like light moving through water.
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05; const amt = ctx.createGain(); amt.gain.value = 260;
    lfo.connect(amt).connect(this.padFilter.frequency); lfo.start();
    this.padGain.connect(this.padFilter).connect(this.buses.music);
    this.buildPad(tide);
    this.padGain.gain.setTargetAtTime(0.32, ctx.currentTime, 2.5);
    // Danger: a low, slow heartbeat (not a buzz) that swells when threats are near.
    this.dangerGain = ctx.createGain(); this.dangerGain.gain.value = 0; this.dangerGain.connect(this.buses.music);
    this.nextNote = ctx.currentTime + 0.4; this.step = 0;
    this.timer = window.setInterval(() => this.schedule(), 90);
  }

  stopMusic(): void {
    if (!this.ctx || !this.musicOn) return;
    const t = this.ctx.currentTime;
    this.padGain.gain.setTargetAtTime(0, t, 0.6);
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const voices = this.padVoices; this.padVoices = [];
    setTimeout(() => voices.forEach((v) => v.o.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } })), 3000);
    this.musicOn = false;
  }

  private chord(tide: TideId): number[] {
    const { root, scale } = TIDE_MUSIC[tide];
    return [root - 12, root + (scale[2] ?? 4), root + (scale[3] ?? 7), root + 12 + (scale[1] ?? 2)];
  }

  private buildPad(tide: TideId): void {
    const ctx = this.ctx as AudioContext;
    this.padVoices = this.chord(tide).map((m, i) => {
      const g = ctx.createGain(); g.gain.value = i === 0 ? 0.32 : 0.2;
      const p = ctx.createStereoPanner(); p.pan.value = [-0.4, 0.3, -0.2, 0.45][i] ?? 0;
      const o = [-7, 0, 6].map((det) => {
        const osc = ctx.createOscillator(); osc.type = i === 0 ? "sine" : "triangle";
        osc.frequency.value = mtof(m); osc.detune.value = det; osc.connect(g); osc.start(); return osc;
      });
      g.connect(p).connect(this.padGain);
      return { o, g };
    });
  }

  setTide(tide: TideId): void {
    if (!this.ctx || !this.musicOn) return;
    this.tide = tide;
    const t = this.ctx.currentTime;
    this.chord(tide).forEach((m, i) => this.padVoices[i]?.o.forEach((o) => o.frequency.setTargetAtTime(mtof(m), t, 1.2)));
  }

  /** 0..1, how close danger is: brightens the pad, adds a heartbeat, quickens the mallets. */
  setDanger(level: number): void {
    if (!this.ctx || !this.musicOn) return;
    this.danger = Math.max(0, Math.min(1, level));
    const t = this.ctx.currentTime;
    this.padFilter.frequency.setTargetAtTime(700 + this.danger * 900, t, 0.5);
    this.dangerGain.gain.setTargetAtTime(this.danger * 0.9, t, 0.3);
  }

  /** Look-ahead scheduler: places the next notes slightly in the future for sample-accurate timing. */
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicOn) return;
    const { root, scale, bpm } = TIDE_MUSIC[this.tide];
    const beat = 60 / (bpm * (1 + this.danger * 0.35)) / 2; // eighth notes
    while (this.nextNote < ctx.currentTime + 0.25) {
      const s = this.step++;
      const t = this.nextNote;
      // Sparse generative mallet line: higher chance on strong beats, octave leaps for air.
      const strong = s % 4 === 0;
      if (Math.random() < (strong ? 0.55 : 0.22)) {
        const deg = scale[Math.floor(Math.random() * scale.length)] ?? 0;
        const oct = Math.random() < 0.3 ? 24 : 12;
        this.mallet(mtof(root + oct + deg), t, strong ? 0.07 : 0.045, (Math.random() - 0.5) * 0.8);
      }
      // A soft low bass note every bar.
      if (s % 16 === 0) this.mallet(mtof(root - 12), t, 0.08, 0, true);
      // Heartbeat in danger: lub-dub on beats 1 and 3.
      if (this.danger > 0.05 && s % 8 === 0) { this.heartbeat(t); }
      // Occasional distant wave swell for ocean texture (no constant hiss).
      if (s % 64 === 32 && Math.random() < 0.6) this.wave(t);
      this.nextNote += beat;
    }
  }

  /** FM mallet: a sine carrier with a decaying 3.5:1 modulator gives a soft marimba/bell tone. */
  private mallet(f: number, t: number, peak: number, pan: number, bass = false): void {
    const ctx = this.ctx as AudioContext;
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    car.frequency.value = f; mod.frequency.value = f * (bass ? 2 : 3.5);
    mg.gain.setValueAtTime(f * (bass ? 0.8 : 2.2), t); mg.gain.exponentialRampToValueAtTime(f * 0.01, t + (bass ? 0.6 : 0.35));
    const dur = bass ? 2.4 : 1.8;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    mod.connect(mg).connect(car.frequency); car.connect(g).connect(p).connect(this.buses.music);
    car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }

  private heartbeat(t: number): void {
    const ctx = this.ctx as AudioContext;
    for (const [dt, a] of [[0, 1], [0.22, 0.7]] as const) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(70, t + dt); o.frequency.exponentialRampToValueAtTime(42, t + dt + 0.18);
      g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.5 * a, t + dt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.25);
      o.connect(g).connect(this.dangerGain); o.start(t + dt); o.stop(t + dt + 0.3);
    }
  }

  private wave(t: number): void {
    const ctx = this.ctx as AudioContext;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.5;
    f.frequency.setValueAtTime(250, t); f.frequency.linearRampToValueAtTime(900, t + 1.6); f.frequency.linearRampToValueAtTime(200, t + 4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 1.6); g.gain.linearRampToValueAtTime(0.0001, t + 4.2);
    const p = ctx.createStereoPanner(); p.pan.setValueAtTime(-0.6, t); p.pan.linearRampToValueAtTime(0.6, t + 4);
    s.connect(f).connect(g).connect(p).connect(this.buses.music); s.start(t); s.stop(t + 4.3);
  }

  // ---------------------------------------------------------------- effects
  play(name: Sfx, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    // Rate-limit identical sounds (e.g. many shells in one frame) so they never stack into a spike.
    if (now - (this.lastPlay.get(name) ?? -1) < 0.03) return;
    this.lastPlay.set(name, now);
    const bus = name === "tap" || name === "chime" ? this.buses.ui : this.buses.effects;
    const t = now + 0.005;
    const vary = Math.pow(2, ((Math.random() - 0.5) * 1.2) / 12); // +-0.6 semitone
    const out = ctx.createStereoPanner(); out.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(bus);

    const env = (g: GainNode, at: number, a: number, peak: number, dcy: number) => {
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + a + dcy);
    };
    const fm = (f: number, ratio: number, index: number, at: number, peak: number, dur: number, dest: AudioNode = out) => {
      const c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
      c.frequency.value = f; m.frequency.value = f * ratio;
      mg.gain.setValueAtTime(f * index, at); mg.gain.exponentialRampToValueAtTime(f * 0.01, at + dur * 0.6);
      env(g, at, 0.004, peak, dur);
      m.connect(mg).connect(c.frequency); c.connect(g).connect(dest);
      c.start(at); m.start(at); c.stop(at + dur + 0.05); m.stop(at + dur + 0.05);
    };
    const sweep = (type: OscillatorType, f0: number, f1: number, at: number, peak: number, dur: number, a = 0.004) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
      o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
      env(g, at, a, peak, dur); o.connect(g).connect(out); o.start(at); o.stop(at + a + dur + 0.05);
    };
    const noise = (at: number, dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, peak: number, a = 0.003) => {
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
      const g = ctx.createGain(); env(g, at, a, peak, dur);
      s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.5); s.stop(at + a + dur + 0.05);
    };
    const bubbles = (at: number, n: number, base: number, peak: number) => {
      for (let i = 0; i < n; i++) { // rising sine chirps: the classic bubble "bloop"
        const tt = at + i * (0.025 + Math.random() * 0.04), f = base * (0.7 + Math.random() * 0.9);
        sweep("sine", f, f * 2.2, tt, peak * (0.5 + Math.random() * 0.5), 0.05 + Math.random() * 0.05, 0.002);
      }
    };

    switch (name) {
      case "tap": // soft glassy click
        fm(1760 * vary, 2, 0.6, t, 0.12, 0.08); noise(t, 0.02, "highpass", 6000, 4000, 0.7, 0.05, 0.001); break;
      case "chime": // three-note rising bell arpeggio
        [0, 4, 7, 12].forEach((s, i) => fm(mtof(84 + s) * vary, 3.5, 1.4, t + i * 0.07, 0.09, 1.4)); break;
      case "cork": // the pop: pressure thump + bright snap + fizzy release + bubbles
        sweep("sine", 260 * vary, 70, t, 0.55, 0.09, 0.001);
        noise(t, 0.035, "bandpass", 3200, 1800, 2.5, 0.5, 0.0008);
        noise(t + 0.03, 0.5, "highpass", 5000, 9000, 0.5, 0.08, 0.02);
        bubbles(t + 0.08, 6, 500, 0.12);
        fm(mtof(91) * vary, 2.01, 1, t + 0.16, 0.06, 1.1); break;
      case "swell": // sealing: a big soft wave swelling and receding, with a low bloom
        noise(t, 2.2, "lowpass", 300, 1400, 0.7, 0.3, 0.9);
        sweep("sine", 98, 82, t + 0.2, 0.18, 2, 0.6);
        bubbles(t + 0.9, 8, 380, 0.08); break;
      case "thud": // hit: body thump + crunch + muffled splash
        sweep("sine", 150 * vary, 38, t, 0.9, 0.32, 0.001);
        noise(t, 0.09, "bandpass", 900, 300, 1.2, 0.45, 0.001);
        noise(t + 0.02, 0.35, "lowpass", 2400, 400, 0.6, 0.18, 0.01); break;
      case "shell": { // bright two-tone pickup, pitch climbs with variation
        const f = mtof(88) * vary;
        fm(f, 2.76, 1.2, t, 0.11, 0.35); fm(f * 1.5, 2.76, 0.8, t + 0.06, 0.08, 0.45); break;
      }
      case "dash": // whoosh: band-passed noise sweeping up then down, plus a bubbly trail
        noise(t, 0.32, "bandpass", 500, 2600, 1.4, 0.28, 0.03);
        bubbles(t + 0.08, 5, 700, 0.07); break;
      case "pulse": // lantern sonar ping
        fm(mtof(69) * vary, 1.5, 2.5, t, 0.08, 0.9); sweep("sine", 330, 520, t, 0.04, 0.6, 0.05); break;
      case "trap": // ominous detuned stab
        sweep("sawtooth", 196 * vary, 98, t, 0.12, 0.35, 0.003); sweep("sawtooth", 207 * vary, 103, t, 0.1, 0.35, 0.003);
        noise(t, 0.12, "lowpass", 1200, 200, 0.8, 0.2, 0.001); break;
      case "gift": // sparkling major arpeggio with shimmer
        [0, 4, 7, 11, 14].forEach((s, i) => fm(mtof(79 + s) * vary, 4, 1.1, t + i * 0.055, 0.075, 1.2));
        noise(t + 0.05, 0.6, "highpass", 7000, 11000, 0.4, 0.05, 0.05); break;
    }
  }
}

export const audio = new AudioEngine();
