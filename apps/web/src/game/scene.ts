import Phaser from "phaser";
import {
  createSim, step, isFinished, dirTo, encodeInput, IN_REVIVE, resultOf, FixedStepLoop, ReplayRecorder, ghostTrack, TICK_HZ, TILE, FP, MAX_TICKS,
  type SimConfig, type SimState, type Replay, type RunResult, type SimEvent,
} from "@driftmail/sim";
import { InputHub } from "./input.js";
import { makeTextures } from "./textures.js";
import { audio } from "../audio.js";
import { getSettings, haptic } from "../settings.js";
import { owns } from "../account.js";

export interface RunHooks {
  onHud(h: { hp: number; shells: number; secondsLeft: number; dashReady: boolean; outcome: string }): void;
  onDowned(canRevive: boolean): void;
  onEnd(result: RunResult, replay: Replay): void;
}
export interface RunParams {
  cfg: SimConfig;
  ghost: Replay | null;
  hooks: RunHooks;
}

const px = (fp: number) => fp / FP;

export class RunScene extends Phaser.Scene {
  private sim!: SimState;
  private prev = { x: 0, y: 0 };
  private loop = new FixedStepLoop(TICK_HZ);
  private recorder!: ReplayRecorder;
  input2!: InputHub;
  private params!: RunParams;
  private sprites!: {
    player: Phaser.GameObjects.Image;
    ghost: Phaser.GameObjects.Image | null;
    enemies: Phaser.GameObjects.Image[];
    traps: Phaser.GameObjects.Image[];
    gifts: Phaser.GameObjects.Image[];
    shells: Phaser.GameObjects.Image[];
  };
  private ghostPts: Int16Array | null = null;
  private hitStop = 0;
  private paused = false;
  private ended = false;
  private splash!: Phaser.GameObjects.Particles.ParticleEmitter;
  private stickGfx!: Phaser.GameObjects.Graphics;
  private ripples!: Phaser.GameObjects.Graphics;
  private rippleList: { x: number; y: number; r: number; a: number; color: number }[] = [];
  private fog: Phaser.GameObjects.Graphics | null = null;

  constructor() {
    super("run");
  }

  init(params: RunParams): void {
    this.params = params;
    this.ended = false;
    this.paused = false;
    this.loop.reset();
  }

  create(): void {
    makeTextures(this);
    const { cfg, ghost } = this.params;
    this.sim = createSim(cfg);
    this.recorder = new ReplayRecorder(cfg);
    const lvl = this.sim.level;
    const W = lvl.cols * 16, H = lvl.rows * 16;
    this.cameras.main.setBackgroundColor(getSettings().theme === "dark" ? "#06121F" : "#BFDDEB");
    // Water shimmer layer + rocks baked into one render texture (cheap to draw every frame).
    const rt = this.add.renderTexture(0, 0, W, H).setOrigin(0);
    const g = this.make.graphics({}, false);
    const dark = getSettings().theme === "dark";
    for (let y = 0; y < lvl.rows; y++)
      for (let x = 0; x < lvl.cols; x++) {
        if (lvl.solid[y * lvl.cols + x]) {
          g.fillStyle(dark ? 0x12304d : 0x5f8aa3, 1);
          g.fillRoundedRect(x * 16 - 1, y * 16 - 1, 18, 18, 5);
        } else if ((x * 7 + y * 13) % 11 === 0) {
          g.fillStyle(dark ? 0x0b1e33 : 0xd6ecf5, 1);
          g.fillCircle(x * 16 + 8, y * 16 + 8, 1.2);
        }
      }
    g.lineStyle(1, dark ? 0x2a6f97 : 0x2b4a60, 0.5);
    for (let y = 0; y < lvl.rows; y++)
      for (let x = 0; x < lvl.cols; x++)
        if (lvl.solid[y * lvl.cols + x] && y + 1 < lvl.rows && !lvl.solid[(y + 1) * lvl.cols + x]) g.lineBetween(x * 16, y * 16 + 16, x * 16 + 16, y * 16 + 16);
    rt.draw(g); g.destroy();
    const surround = this.add.graphics().setDepth(-1);
    surround.fillStyle(dark ? 0x030a14 : 0x9cc4d6, 1);
    surround.fillRect(-4000, -4000, 8000 + W, 4000).fillRect(-4000, H, 8000 + W, 4000).fillRect(-4000, 0, 4000, H).fillRect(W, 0, 4000, H);
    const rim = this.add.graphics().setDepth(1);
    rim.lineStyle(2, 0x3ce7f0, 0.25).strokeRoundedRect(-2, -2, W + 4, H + 4, 10);

    const cove = this.add.image(lvl.cove.tx * 16 + 8, lvl.cove.ty * 16 + 8, "cove");
    this.tweens.add({ targets: cove, scale: 1.15, yoyo: true, repeat: -1, duration: 1200, ease: "Sine.inOut" });
    this.ripples = this.add.graphics();
    const s = this.sim;
    this.sprites = {
      shells: s.shells.map((sh) => this.add.image(px(sh.x), px(sh.y), "shell")),
      traps: s.traps.map((t) => {
        const im = this.add.image(px(t.x), px(t.y), t.kind);
        if (t.kind === "whirlpool") this.tweens.add({ targets: im, angle: 360, repeat: -1, duration: 2400 });
        if (t.inherited) im.setTint(0xffe2b8);
        return im;
      }),
      gifts: s.gifts.map((gf) => {
        const im = this.add.image(px(gf.x), px(gf.y), gf.kind);
        this.tweens.add({ targets: im, y: im.y - 2, yoyo: true, repeat: -1, duration: 900, ease: "Sine.inOut" });
        return im;
      }),
      enemies: s.enemies.map((e) => this.add.image(px(e.x), px(e.y), e.kind)),
      ghost: null,
      player: this.add.image(px(s.player.x), px(s.player.y), "player").setDepth(5),
    };
    const skin = getSettings().skin;
    if (skin === "skin_coral" && owns("skin_coral")) this.baseTint = 0xff9a7a;
    if (skin === "skin_aurora" && owns("skin_aurora")) this.aurora = true;
    if (ghost) {
      try {
        this.ghostPts = ghostTrack(ghost);
        this.sprites.ghost = this.add.image(px(s.player.x), px(s.player.y), "ghost").setAlpha(0).setDepth(4);
        this.tweens.add({ targets: this.sprites.ghost, alpha: 0.45, duration: 1200, delay: 600 });
      } catch { this.ghostPts = null; }
    }
    this.splash = this.add.particles(0, 0, "dot", {
      lifespan: 500, speed: { min: 30, max: 90 }, scale: { start: 0.6, end: 0 }, alpha: { start: 0.9, end: 0 },
      tint: [0x3ce7f0, 0xf2fbff], emitting: false,
    }).setDepth(6);
    if (lvl.tide === "fog") this.fog = this.add.graphics().setDepth(8).setScrollFactor(0);
    this.stickGfx = this.add.graphics().setScrollFactor(0).setDepth(10);

    const cam = this.cameras.main;
    this.worldSize = { W, H };
    cam.startFollow(this.sprites.player, true, 0.12, 0.12);
    this.fitZoom();
    this.scale.on("resize", () => this.fitZoom());

    this.input2 = new InputHub(this.game.canvas);
    this.input2.onPause = () => this.setPaused(!this.paused);
    this.prev = { x: s.player.x, y: s.player.y };
    audio.startMusic(lvl.tide);
    this.events.once("shutdown", () => this.input2.dispose());
    document.addEventListener("visibilitychange", this.onHide);
    this.events.once("shutdown", () => document.removeEventListener("visibilitychange", this.onHide));
  }

  private onHide = () => { if (document.hidden && !this.ended) this.setPaused(true); };

  setPaused(p: boolean): void {
    if (this.ended) return;
    this.paused = p;
    this.loop.reset();
    window.dispatchEvent(new CustomEvent("driftmail:pause", { detail: p }));
  }

  revive(): void {
    this.input2.queueRevive();
  }

  private fitZoom(): void {
    const { width, height } = this.scale.gameSize;
    // Show roughly 300 x 440 world px on phones, more on large screens, never below 1x.
    const z = Math.max(1, Math.min(width / 300, height / 440, 4));
    const cam = this.cameras.main;
    cam.setZoom(z);
    // When the viewport is wider/taller than the level, centre the level instead of pinning it
    // to the top-left (avoids a dead zone on desktop).
    const vw = width / z, vh = height / z;
    const { W, H } = this.worldSize;
    cam.setBounds(Math.min(0, (W - vw) / 2), Math.min(0, (H - vh) / 2), Math.max(W, vw), Math.max(H, vh));
  }
  private worldSize = { W: 448, H: 704 };

  /** Test-only autopilot (e2e builds): steers to the cove at high speed with real, recorded inputs. */
  turbo = false;
  private autopilotInput(): number {
    const s = this.sim;
    if (s.outcome === "downed") return IN_REVIVE;
    const lvl = s.level;
    const dir = dirTo(lvl.cove.tx * TILE + TILE / 2 - s.player.x, lvl.cove.ty * TILE + TILE / 2 - s.player.y);
    const wiggle = (s.tick >> 5) % 3 === 0 ? ((s.tick >> 7) % 2 ? 6 : -6) : 0;
    return encodeInput((dir + wiggle) & 31, true, s.tick % 97 === 0);
  }
  probe(): { x: number; y: number; tick: number; outcome: string } {
    return { x: this.sim.player.x, y: this.sim.player.y, tick: this.sim.tick, outcome: this.sim.outcome };
  }

  override update(_time: number, delta: number): void {
    if (this.paused || this.ended) return;
    if (this.turbo) {
      for (let i = 0; i < 600 && !isFinished(this.sim); i++) {
        const input = this.autopilotInput();
        this.prev = { x: this.sim.player.x, y: this.sim.player.y };
        this.recorder.record(input);
        step(this.sim, input);
      }
      if (isFinished(this.sim)) { this.finish(); return; }
      this.render(1);
      return;
    }
    const { steps } = this.loop.advance(delta);
    for (let i = 0; i < steps; i++) {
      if (this.hitStop > 0) { this.hitStop--; continue; } // hit-stop freezes sim ticks for 3 frames
      if (this.sim.outcome === "downed" && this.downedShown === false) { this.downedShown = true; this.params.hooks.onDowned(this.sim.revivesUsed < 1); }
      const input = this.input2.sample();
      this.prev = { x: this.sim.player.x, y: this.sim.player.y };
      this.recorder.record(input);
      step(this.sim, input);
      if (this.sim.outcome === "running") this.downedShown = false;
      this.handleEvents(this.sim.events);
      if (isFinished(this.sim)) { this.finish(); break; }
    }
    this.render(this.loop.advance(0).alpha);
  }
  private downedShown = false;
  private baseTint = 0xffffff;
  private aurora = false;

  private finish(): void {
    this.ended = true;
    const result = resultOf(this.sim);
    const replay = this.recorder.finish();
    this.time.delayedCall(700, () => this.params.hooks.onEnd(result, replay));
  }

  private handleEvents(evts: SimEvent[]): void {
    const reduced = getSettings().reducedMotion;
    const cam = this.cameras.main;
    const panOf = (x: number) => Math.max(-1, Math.min(1, (px(x) - cam.midPoint.x) / (cam.width / cam.zoom / 2)));
    for (const e of evts) {
      switch (e.t) {
        case "hit":
          audio.play("thud", panOf(e.x)); haptic(40); this.hitStop = 3;
          if (!reduced) cam.shake(140, 0.006);
          this.burst(e.x, e.y, 0xff6b6b, 14);
          break;
        case "shell": audio.play("shell", panOf(e.x)); this.burst(e.x, e.y, 0xffd9b0, 6); break;
        case "gift": audio.play("gift", panOf(e.x)); haptic([20, 30, 20]); this.burst(e.x, e.y, 0x5ef2a6, 16); break;
        case "trap": audio.play("trap", panOf(e.x)); if (e.kind === "mine") { this.burst(e.x, e.y, 0xffb547, 24); if (!reduced) cam.shake(200, 0.01); } break;
        case "pulse": audio.play("pulse", panOf(e.x)); this.addRipple(px(e.x), px(e.y), 0xffb547); break;
        case "dash": audio.play("dash"); this.addRipple(px(this.sim.player.x), px(this.sim.player.y), 0x3ce7f0); break;
        case "revive": audio.play("chime"); haptic([30, 40, 60]); break;
        case "downed": haptic(120); break;
        case "end": if (e.outcome === "cove") { audio.play("chime"); haptic([20, 40, 20, 40]); } break;
      }
    }
  }

  private burst(x: number, y: number, tint: number, n: number): void {
    if (getSettings().reducedMotion || getSettings().lowFx) n = Math.ceil(n / 4);
    this.splash.setParticleTint(tint);
    this.splash.explode(n, px(x), px(y));
    this.addRipple(px(x), px(y), tint);
  }
  private addRipple(x: number, y: number, color: number): void {
    if (this.rippleList.length < 24) this.rippleList.push({ x, y, r: 2, a: 0.7, color });
  }

  private render(alpha: number): void {
    const s = this.sim, sp = this.sprites;
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    sp.player.setPosition(px(lerp(this.prev.x, s.player.x)), px(lerp(this.prev.y, s.player.y)));
    sp.player.setRotation(((s.player.dir / 32) * Math.PI * 2) + Math.PI / 2 - Math.PI / 2);
    sp.player.setAlpha(s.player.iframes > 0 && (s.tick >> 2) % 2 ? 0.4 : 1);
    const skinTint = this.aurora ? Phaser.Display.Color.HSVToRGB(((s.tick / 240) % 1) * 0.35 + 0.4, 0.45, 1).color : this.baseTint;
    sp.player.setTint(s.player.tailwind > 0 ? 0x5ef2a6 : s.player.slow > 0 ? 0x8db3c7 : skinTint);
    s.enemies.forEach((e, i) => {
      const im = sp.enemies[i];
      if (!im) return;
      im.setPosition(px(e.x), px(e.y));
      if (e.kind === "snapper") im.setFlipX(e.vx > 0);
      if (e.kind === "lantern") {
        const phase = e.timer % 150;
        im.setScale(phase < 60 ? 1 + phase / 120 : 1);
        if (phase < 60 && phase % 2 === 0) this.ripples.lineStyle(2, 0xffb547, 1 - phase / 60).strokeCircle(px(e.x), px(e.y), phase * 2);
      }
    });
    s.traps.forEach((t, i) => {
      const im = sp.traps[i];
      if (!im) return;
      im.setVisible(!t.done);
      if (t.kind === "mine" && t.armed > 0) im.setTint((t.armed >> 2) % 2 ? 0xff6b6b : 0xffffff);
    });
    s.gifts.forEach((gf, i) => sp.gifts[i]?.setVisible(!gf.taken));
    s.shells.forEach((sh, i) => sp.shells[i]?.setVisible(!sh.taken));
    if (sp.ghost && this.ghostPts) {
      const i = Math.min(s.tick, this.ghostPts.length / 2 - 1) * 2;
      sp.ghost.setPosition(this.ghostPts[i] ?? 0, this.ghostPts[i + 1] ?? 0);
      if (s.tick * 2 >= this.ghostPts.length && sp.ghost.alpha > 0.2) sp.ghost.setAlpha(0.2);
    }
    // Ripples (cheap expanding rings in place of a full-screen shader).
    this.ripples.clear();
    this.rippleList = this.rippleList.filter((r) => {
      r.r += 1.2; r.a -= 0.025;
      if (r.a <= 0) return false;
      this.ripples.lineStyle(1.5, r.color, r.a).strokeCircle(r.x, r.y, r.r);
      return true;
    });
    // Fog: radial vignette that tracks the player.
    if (this.fog) {
      const cam = this.cameras.main;
      this.fog.clear();
      const sx = (sp.player.x - cam.worldView.x) * cam.zoom, sy = (sp.player.y - cam.worldView.y) * cam.zoom;
      for (let k = 0; k < 6; k++) {
        this.fog.lineStyle(cam.width, 0x06121f, 0.14);
        this.fog.strokeCircle(sx, sy, (90 + k * 26) * cam.zoom * 0.6 + cam.width / 2);
      }
    }
    // Virtual stick
    const st = this.input2.stick;
    this.stickGfx.clear();
    if (st.active) {
      this.stickGfx.fillStyle(0xffffff, 0.08).fillCircle(st.ox, st.oy, 56).lineStyle(1, 0xffffff, 0.3).strokeCircle(st.ox, st.oy, 56);
      this.stickGfx.fillStyle(0x3ce7f0, 0.6).fillCircle(st.x, st.y, 22);
    }
    const cam = this.cameras.main;
    this.input2.setPlayerScreen((sp.player.x - cam.worldView.x) * cam.zoom, (sp.player.y - cam.worldView.y) * cam.zoom);
    // Danger: nearest snapper/lantern distance drives the music's danger layer.
    let near = Infinity;
    for (const e of s.enemies) if (e.kind !== "drifter") near = Math.min(near, Math.hypot(e.x - s.player.x, e.y - s.player.y) / FP);
    audio.setDanger(near < 120 ? 1 - near / 120 : 0);
    this.params.hooks.onHud({
      hp: Math.max(0, s.player.hp), shells: s.shellsTaken,
      secondsLeft: Math.max(0, Math.ceil((MAX_TICKS - s.tick) / TICK_HZ)), dashReady: s.player.dashCd === 0, outcome: s.outcome,
    });
    void TILE;
  }
}
