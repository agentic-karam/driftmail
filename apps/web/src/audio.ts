import type { TideId } from "@driftmail/sim";
import { getSettings, onSettings, type Settings } from "./settings.js";

/**
 * Fully generative audio (Web Audio API): no sample files, so every sound is original.
 * Buses: music / effects / ui -> master. Unlocked on the first user gesture.
 */
export type Sfx = "tap" | "chime" | "cork" | "swell" | "thud" | "shell" | "dash" | "pulse" | "trap" | "gift";

const TIDE_CHORDS: Record<TideId, number[]> = {
  calm: [146.83, 220.0, 277.18, 329.63], // D maj9-ish
  drift: [130.81, 196.0, 246.94, 329.63],
  fog: [138.59, 207.65, 246.94, 311.13],
  mirrored: [155.56, 233.08, 277.18, 349.23],
  riptide: [123.47, 185.0, 220.0, 293.66],
  swarm: [116.54, 174.61, 233.08, 277.18],
};

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<"music" | "effects" | "ui", GainNode>;
  private pad: OscillatorNode[] = [];
  private padGain!: GainNode;
  private waveGain!: GainNode;
  private dangerGain!: GainNode;
  private dangerOsc: OscillatorNode | null = null;
  private noise!: AudioBuffer;
  private musicOn = false;

  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    const bus = () => { const g = ctx.createGain(); g.connect(this.master); return g; };
    this.buses = { music: bus(), effects: bus(), ui: bus() };
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; } // brown noise
    this.apply(getSettings());
    onSettings((s) => this.apply(s));
    document.addEventListener("visibilitychange", () => this.fadeTo(document.hidden ? 0 : 1, 0.6));
    // iOS needs a sound in the gesture to fully unlock.
    const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, 22050); b.connect(this.master); b.start();
  }

  private apply(s: Settings): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : 1, t, 0.05);
    this.buses.music.gain.setTargetAtTime(s.music * 0.5, t, 0.1);
    this.buses.effects.gain.setTargetAtTime(s.effects, t, 0.05);
    this.buses.ui.gain.setTargetAtTime(s.ui * 0.7, t, 0.05);
  }

  fadeTo(v: number, secs: number): void {
    if (!this.ctx) return;
    const muted = getSettings().muted;
    this.master.gain.setTargetAtTime(muted ? 0 : v, this.ctx.currentTime, secs / 3);
  }

  startMusic(tide: TideId): void {
    if (!this.ctx || this.musicOn) { this.setTide(tide); return; }
    const ctx = this.ctx;
    this.musicOn = true;
    // Waves: filtered brown noise with a slow swell LFO.
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 600;
    this.waveGain = ctx.createGain(); this.waveGain.gain.value = 0.25;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.18;
    lfo.connect(lfoAmt).connect(this.waveGain.gain);
    src.connect(lp).connect(this.waveGain).connect(this.buses.music);
    src.start(); lfo.start();
    // Pad: four detuned sines through a soft lowpass.
    this.padGain = ctx.createGain(); this.padGain.gain.value = 0;
    const padLp = ctx.createBiquadFilter(); padLp.type = "lowpass"; padLp.frequency.value = 900;
    this.padGain.connect(padLp).connect(this.buses.music);
    this.pad = TIDE_CHORDS[tide].map((f, i) => {
      const o = ctx.createOscillator(); o.type = i % 2 ? "triangle" : "sine"; o.frequency.value = f; o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain(); g.gain.value = 0.06; o.connect(g).connect(this.padGain); o.start(); return o;
    });
    this.padGain.gain.setTargetAtTime(1, ctx.currentTime, 3);
    // Danger layer: low pulsing sub that fades in as threats close in.
    this.dangerGain = ctx.createGain(); this.dangerGain.gain.value = 0;
    const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = 55;
    const dl = ctx.createBiquadFilter(); dl.type = "lowpass"; dl.frequency.value = 180;
    const trem = ctx.createOscillator(); trem.frequency.value = 2.2;
    const tremAmt = ctx.createGain(); tremAmt.gain.value = 0.5;
    const tremGain = ctx.createGain(); tremGain.gain.value = 0.5;
    trem.connect(tremAmt).connect(tremGain.gain);
    o.connect(dl).connect(tremGain).connect(this.dangerGain).connect(this.buses.music);
    o.start(); trem.start(); this.dangerOsc = o;
  }

  setTide(tide: TideId): void {
    if (!this.ctx || !this.pad.length) return;
    const t = this.ctx.currentTime;
    TIDE_CHORDS[tide].forEach((f, i) => this.pad[i]?.frequency.setTargetAtTime(f, t, 1.5));
  }

  /** 0..1, how close danger is. Fades the danger layer and slightly ducks the pad. */
  setDanger(level: number): void {
    if (!this.ctx || !this.dangerOsc) return;
    const t = this.ctx.currentTime;
    this.dangerGain.gain.setTargetAtTime(Math.min(1, level) * 0.22, t, 0.4);
    this.padGain.gain.setTargetAtTime(1 - level * 0.35, t, 0.6);
  }

  play(name: Sfx, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const bus = name === "tap" || name === "chime" ? this.buses.ui : this.buses.effects;
    const t = ctx.currentTime;
    const vary = 1 + (Math.random() - 0.5) * 0.12; // pitch variation so repeats aren't robotic
    const out = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (out) { out.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(bus); }
    const dest: AudioNode = out ?? bus;
    const env = (g: GainNode, a: number, peak: number, dcy: number) => {
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
    };
    const tone = (type: OscillatorType, f0: number, f1: number, dur: number, peak: number, a = 0.005) => {
      const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = type;
      o.frequency.setValueAtTime(f0 * vary, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * vary), t + dur);
      env(g, a, peak, dur); o.connect(g).connect(dest); o.start(t); o.stop(t + a + dur + 0.05);
    };
    const noise = (dur: number, freq: number, q: number, peak: number, a = 0.01) => {
      const s = ctx.createBufferSource(); s.buffer = this.noise; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq * vary; f.Q.value = q;
      const g = ctx.createGain(); env(g, a, peak, dur); s.connect(f).connect(g).connect(dest); s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
    };
    switch (name) {
      case "tap": tone("sine", 880, 660, 0.06, 0.18); break;
      case "chime": [1318.5, 1975.5, 2637].forEach((f, i) => setTimeout(() => this.ping(f * vary, dest), i * 70)); break;
      case "cork": tone("square", 420, 90, 0.07, 0.25, 0.002); noise(0.08, 2400, 3, 0.4, 0.002); setTimeout(() => this.ping(1567.98 * vary, dest), 120); break;
      case "swell": noise(1.6, 500, 0.7, 0.5, 0.6); break;
      case "thud": tone("sine", 120, 40, 0.25, 0.7, 0.003); noise(0.12, 200, 1, 0.3, 0.002); break;
      case "shell": tone("triangle", 1046.5, 1568, 0.12, 0.2); break;
      case "dash": noise(0.25, 900, 1.2, 0.25, 0.02); break;
      case "pulse": tone("sine", 330, 520, 0.5, 0.08, 0.05); break;
      case "trap": tone("sawtooth", 220, 70, 0.3, 0.2, 0.004); break;
      case "gift": [783.99, 1046.5, 1318.5].forEach((f, i) => setTimeout(() => this.ping(f * vary, dest), i * 60)); break;
    }
  }

  private ping(f: number, dest: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 1);
  }
}

export const audio = new AudioEngine();
