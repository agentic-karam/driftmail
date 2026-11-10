import Phaser from "phaser";
import {
  createSim, step, isFinished, dirTo, encodeInput, IN_REVIVE, resultOf, FixedStepLoop, ReplayRecorder, ghostTrack, TICK_HZ, TILE, FP, MAX_TICKS,
  type SimConfig, type SimState, type Replay, type RunResult, type SimEvent,
} from "@driftmail/sim";
import { InputHub } from "./input.js";
import { makeTextures, makeCaustics, setTexScale, texScaleOf } from "./textures.js";
import { bakeTerrain, makeBackdrop, makeOverlays, PALETTES, worldHash } from "./world.js";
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
type Img = Phaser.GameObjects.Image;
interface Kelp { im: Img; base: number; bend: number }

/**
 * Renders the deterministic sim. The sim is untouched by anything here: all of this is
 * presentation (layers, light, particles, parallax), so replays stay bit-identical.
 *
 * Layers, back to front: parallax abyss, baked terrain, kelp, caustic light, shadows, pickups,
 * enemies, ghost, player light, player, particles. A second camera at zoom 1 draws the
 * screen-space overlays (light shafts, vignette, fog, danger glow, touch stick).
 */
export class RunScene extends Phaser.Scene {
  private sim!: SimState;
  private prev = { x: 0, y: 0 };
  private loop = new FixedStepLoop(TICK_HZ);
  private recorder!: ReplayRecorder;
  input2!: InputHub;
  private params!: RunParams;
  private sprites!: {
    player: Img; ghost: Img | null; enemies: Img[]; traps: Img[]; gifts: Img[]; shells: Img[];
  };
  private shadows: { of: Img; sh: Img }[] = [];
  private ghostPts: Int16Array | null = null;
  private hitStop = 0;
  private paused = false;
  private ended = false;
  private dpr = 1;
  private world!: Phaser.GameObjects.Layer;
  private ui!: Phaser.GameObjects.Layer;
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private splash!: Phaser.GameObjects.Particles.ParticleEmitter;
  private wake!: Phaser.GameObjects.Particles.ParticleEmitter;
  private stickGfx!: Phaser.GameObjects.Graphics;
  private ripples!: Phaser.GameObjects.Graphics;
  private rippleList: { x: number; y: number; r: number; a: number; color: number; w: number }[] = [];
  private fog: Img | null = null;
  private backdrop!: Phaser.GameObjects.TileSprite;
  private backdropNear!: Phaser.GameObjects.TileSprite;
  private caustics: Phaser.GameObjects.TileSprite | null = null;
  private rays!: Phaser.GameObjects.TileSprite;
  private vignette!: Img;
  private danger!: Img;
  private playerLight!: Img;
  private youRing!: Img;
  private youChev!: Img;
  private youTag!: Phaser.GameObjects.Container;
  private ghostTag: Phaser.GameObjects.Container | null = null;
  private tagUntilTick = 0;
  private heading = -Math.PI / 2;
  private lanternLights: Img[] = [];
  private kelp: Kelp[] = [];
  private look = { x: 0, y: 0 };
  private worldSize = { W: 448, H: 704 };
  private downedShown = false;
  private baseTint = 0xffffff;
  private aurora = false;
  private t0 = 0;

  constructor() { super("run"); }

  init(params: RunParams): void {
    this.params = params;
    this.ended = false;
    this.paused = false;
    this.loop.reset();
    this.shadows = []; this.kelp = []; this.lanternLights = []; this.rippleList = [];
  }

  /** Image whose texture was rasterised at high resolution, shown at its world size. */
  private img(x: number, y: number, key: string, layer = this.world): Img {
    const im = this.add.image(x, y, key).setScale(1 / (texScaleOf[key] ?? 1));
    layer.add(im);
    return im;
  }
  private base(key: string): number { return 1 / (texScaleOf[key] ?? 1); }
  private withShadow(im: Img): Img {
    // Soft contact shadow: a blurred dark blob sized to the sprite, never a hard silhouette copy.
    const sh = this.add.image(im.x, im.y, "blob").setAlpha(0.5).setDepth(3);
    sh.setData("sx", (im.displayWidth / 32) * 1.15).setData("sy", (im.displayHeight / 32) * 0.75);
    this.world.add(sh);
    this.shadows.push({ of: im, sh });
    return im;
  }

  create(): void {
    this.dpr = (this.registry.get("dpr") as number) || 1;
    const { cfg, ghost } = this.params;
    this.sim = createSim(cfg);
    this.recorder = new ReplayRecorder(cfg);
    const lvl = this.sim.level;
    const W = lvl.cols * 16, H = lvl.rows * 16;
    this.worldSize = { W, H };
    const settings = getSettings();
    const dark = settings.theme === "dark";
    const pal = PALETTES[dark ? "dark" : "light"];
    const fancy = !settings.lowFx;
    const zoom = this.targetZoom();
    setTexScale(zoom);
    makeTextures(this);
    makeBackdrop(this, pal);
    makeOverlays(this, pal);
    const R = Math.max(1, Math.min(Math.ceil(zoom), Math.floor(4096 / Math.max(W, H)), fancy ? 4 : 2));
    bakeTerrain(this, lvl, pal, R);
    if (fancy) makeCaustics(this, cfg.levelSeed);
    this.cameras.main.setBackgroundColor(pal.abyssBottom);

    this.world = this.add.layer();
    this.ui = this.add.layer();

    // Parallax deep water around and beyond the level.
    this.backdrop = this.add.tileSprite(0, 0, 10, 10, "abyss").setScrollFactor(0).setDepth(-20);
    this.backdropNear = this.add.tileSprite(0, 0, 10, 10, "abyss-near").setScrollFactor(0).setDepth(-19).setAlpha(dark ? 0.8 : 0.5);
    this.backdrop.setAlpha(dark ? 0.75 : 0.9);
    this.world.add([this.backdrop, this.backdropNear]);
    const floor = this.add.image(0, 0, "floor").setOrigin(0).setScale(1 / R).setDepth(0);
    const terrain = this.add.image(0, 0, "terrain").setOrigin(0).setScale(1 / R).setDepth(2.9);
    this.world.add([floor, terrain]);
    // Light shafts live in the world, on the sea floor and under the rock, so rock occludes them.
    this.rays = this.add.tileSprite(0, -40, W, H + 80, "rays").setOrigin(0).setDepth(2.2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(dark ? 0.75 : 0.35);
    (this.rays as Phaser.GameObjects.TileSprite).setTileScale(W / 512 * 0.9, (H + 80) / 512);
    this.world.add(this.rays);
    const rim = this.add.graphics().setDepth(0.5);
    rim.lineStyle(1.5, 0x3ce7f0, 0.18).strokeRoundedRect(-3, -3, W + 6, H + 6, 12);
    this.world.add(rim);

    // Kelp that sways, and bends away from the boat as it passes.
    let kelpCount = 0;
    for (let y = 1; y < lvl.rows - 1 && kelpCount < 60; y++) for (let x = 1; x < lvl.cols - 1 && kelpCount < 60; x++) {
      const open = !lvl.solid[y * lvl.cols + x];
      if (!open || !lvl.solid[(y + 1) * lvl.cols + x] || worldHash(x, y, 7) > 0.33) continue;
      for (let k = 0; k < 2; k++) {
        const im = this.img(x * 16 + 3 + worldHash(x, y, k) * 10, y * 16 + 15, "kelp").setOrigin(0.5, 0.95).setDepth(3);
        const s = this.base("kelp") * (0.7 + worldHash(x, y, k + 3) * 0.6);
        im.setScale(s);
        if (!dark) im.setAlpha(0.85);
        const baseAng = (worldHash(x, y, k + 5) - 0.5) * 16;
        this.kelp.push({ im, base: baseAng, bend: 0 });
        kelpCount++;
      }
    }

    if (this.caustics === null && fancy) {
      this.caustics = this.add.tileSprite(0, 0, W, H, "caustics").setOrigin(0).setDepth(2.1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(dark ? 0.09 : 0.15);
      this.caustics.setTileScale(0.42);
      this.world.add(this.caustics);
    }

    const cove = this.img(lvl.cove.tx * 16 + 8, lvl.cove.ty * 16 + 8, "cove").setDepth(4);
    const coveLight = this.img(cove.x, cove.y, "light").setDepth(2.5).setBlendMode(Phaser.BlendModes.ADD).setTint(0x5ef2a6).setAlpha(0.5);
    coveLight.setScale(this.base("light") * 1.6);
    this.tweens.add({ targets: cove, scale: cove.scale * 1.12, yoyo: true, repeat: -1, duration: 1200, ease: "Sine.inOut" });
    this.tweens.add({ targets: cove, angle: 360, repeat: -1, duration: 9000 });
    this.tweens.add({ targets: coveLight, alpha: 0.85, yoyo: true, repeat: -1, duration: 1600, ease: "Sine.inOut" });

    this.ripples = this.add.graphics().setDepth(3.5);
    this.world.add(this.ripples);
    const s = this.sim;
    this.sprites = {
      shells: s.shells.map((sh, i) => {
        const im = this.withShadow(this.img(px(sh.x), px(sh.y), "shell").setDepth(4));
        this.tweens.add({ targets: im, alpha: 0.7, yoyo: true, repeat: -1, duration: 700 + (i % 5) * 120, delay: (i * 137) % 900, ease: "Sine.inOut" });
        return im;
      }),
      traps: s.traps.map((t) => {
        const im = this.withShadow(this.img(px(t.x), px(t.y), t.kind).setDepth(4));
        if (t.kind === "whirlpool") this.tweens.add({ targets: im, angle: 360, repeat: -1, duration: 2400 });
        if (t.kind === "urchin") this.tweens.add({ targets: im, scale: im.scale * 1.08, yoyo: true, repeat: -1, duration: 900, ease: "Sine.inOut" });
        if (t.kind === "net") im.setAlpha(0.8).setAngle((t.x * 7 + t.y * 13) % 40 - 20);
        if (t.inherited) im.setTint(0xffe2b8);
        return im;
      }),
      gifts: s.gifts.map((gf) => {
        const im = this.withShadow(this.img(px(gf.x), px(gf.y), gf.kind).setDepth(4));
        this.tweens.add({ targets: im, y: im.y - 2.5, yoyo: true, repeat: -1, duration: 900, ease: "Sine.inOut" });
        const l = this.img(im.x, im.y, "light").setDepth(2.6).setBlendMode(Phaser.BlendModes.ADD).setTint(0x5ef2a6).setAlpha(0.35);
        l.setScale(this.base("light") * 0.7);
        im.setData("light", l);
        return im;
      }),
      enemies: s.enemies.map((e, i) => {
        const im = this.withShadow(this.img(px(e.x), px(e.y), e.kind).setDepth(5));
        if (e.kind === "drifter") this.tweens.add({ targets: im, scaleY: im.scaleY * 0.86, scaleX: im.scaleX * 1.08, yoyo: true, repeat: -1, duration: 650, delay: i * 90, ease: "Sine.inOut" });
        if (e.kind === "lantern" || e.kind === "drifter") {
          const l = this.img(im.x, im.y, "light").setDepth(2.7).setBlendMode(Phaser.BlendModes.ADD).setTint(e.kind === "lantern" ? 0xffb547 : 0xc58cff).setAlpha(e.kind === "lantern" ? 0.75 : 0.35);
          l.setScale(this.base("light") * (e.kind === "lantern" ? 1.3 : 0.7));
          if (!dark) l.setBlendMode(Phaser.BlendModes.NORMAL).setAlpha(e.kind === "lantern" ? 0.45 : 0.25);
          this.lanternLights[i] = l;
        }
        return im;
      }),
      ghost: null,
      player: this.img(px(s.player.x), px(s.player.y), "player").setDepth(7),
    };
    this.withShadow(this.sprites.player);
    this.playerLight = this.img(px(s.player.x), px(s.player.y), "light").setDepth(6.5).setBlendMode(Phaser.BlendModes.ADD).setTint(dark ? 0x3ce7f0 : 0xffffff).setAlpha(dark ? 0.55 : 0.3);
    this.playerLight.setScale(this.base("light") * 2.2);
    // Make the player's own boat unmistakable: a ring under it, a heading chevron, and a "YOU" tag.
    this.youRing = this.img(px(s.player.x), px(s.player.y), "youring").setDepth(6.6).setTint(dark ? 0xffffff : 0x0a7f8f);
    this.youChev = this.img(px(s.player.x), px(s.player.y), "chev").setDepth(7.1).setAlpha(0).setTint(dark ? 0xffffff : 0x0a7f8f);
    this.tagUntilTick = 6 * TICK_HZ;

    const skin = settings.skin;
    if (skin === "skin_coral" && owns("skin_coral")) this.baseTint = 0xff9a7a;
    if (skin === "skin_aurora" && owns("skin_aurora")) this.aurora = true;
    if (ghost) {
      try {
        this.ghostPts = ghostTrack(ghost);
        this.sprites.ghost = this.img(px(s.player.x), px(s.player.y), "ghost").setAlpha(0).setDepth(6);
        this.tweens.add({ targets: this.sprites.ghost, alpha: 0.5, duration: 1200, delay: 600 });
      } catch { this.ghostPts = null; }
    }

    // Particles: impact bursts, a bubbly wake, and marine snow drifting through the water.
    const dotS = this.base("dot");
    this.splash = this.add.particles(0, 0, "dot", {
      lifespan: { min: 380, max: 700 }, speed: { min: 30, max: 110 }, scale: { start: dotS * 0.9, end: 0 }, alpha: { start: 1, end: 0 },
      tint: [0x3ce7f0, 0xf2fbff], emitting: false, blendMode: Phaser.BlendModes.ADD,
    }).setDepth(8);
    this.world.add(this.splash);
    const bubS = this.base("bubble");
    this.wake = this.add.particles(0, 0, "bubble", {
      lifespan: { min: 500, max: 900 }, speedY: { min: -18, max: -6 }, speedX: { min: -8, max: 8 }, scale: { start: bubS * 0.5, end: bubS * 1.1 },
      alpha: { start: 0.75, end: 0 }, frequency: 45, quantity: 1, emitting: false,
    }).setDepth(6.4);
    this.wake.startFollow(this.sprites.player);
    this.world.add(this.wake);
    if (fancy && !settings.reducedMotion) {
      const snow = this.add.particles(0, 0, "dot", {
        x: { min: 0, max: W }, y: { min: 0, max: H }, lifespan: 9000, speedY: { min: -4, max: -1 }, speedX: { min: -3, max: 3 },
        scale: { min: dotS * 0.12, max: dotS * 0.32 }, alpha: { onEmit: () => 0, onUpdate: (_p: Phaser.GameObjects.Particles.Particle, _k: string, t: number) => Math.sin(t * Math.PI) * 0.55 },
        frequency: 140, blendMode: Phaser.BlendModes.ADD, tint: dark ? 0xaef4ff : 0xffffff,
      }).setDepth(7.5);
      snow.fastForward(9000);
      this.world.add(snow);
    }

    // Screen-space overlays on their own camera, so they ignore world zoom.
    this.vignette = this.add.image(0, 0, "vignette").setOrigin(0.5).setAlpha(dark ? 0.6 : 0.3);
    this.danger = this.add.image(0, 0, "vignette").setOrigin(0.5).setTint(0xff3b4a).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    this.ui.add([this.vignette, this.danger]);
    if (lvl.tide === "fog") { this.fog = this.add.image(0, 0, "fogmask"); this.ui.add(this.fog); }
    this.stickGfx = this.add.graphics();
    this.ui.add(this.stickGfx);
    this.youTag = this.makeTag("YOU", 0x3ce7f0, "#04202A");
    if (this.sprites.ghost) this.ghostTag = this.makeTag("GHOST", 0xb9c8d8, "#0B1726");
    if (!settings.reducedMotion) for (let k = 0; k < 3; k++) this.time.delayedCall(250 + k * 420, () => this.addRipple(px(this.sim.player.x), px(this.sim.player.y), 0x3ce7f0, 2));
    this.uiCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCam.ignore(this.world);
    this.cameras.main.ignore(this.ui);

    const cam = this.cameras.main;
    cam.startFollow(this.sprites.player, true, 0.1, 0.1);
    this.fitZoom();
    this.scale.on("resize", this.fitZoom, this);
    this.events.once("shutdown", () => this.scale.off("resize", this.fitZoom, this));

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

  revive(): void { this.input2.queueRevive(); }

  /** Shows roughly 300 x 440 world px (more on big screens); computed in device pixels. */
  private targetZoom(): number {
    const { width, height } = this.scale.gameSize;
    let z = Math.min(width / 300, height / 440);
    // Landscape screens: fill more of the width with the level (less empty sea at the sides) while
    // still showing at least ~340 world px vertically.
    if (width > height * 1.2) z = Math.max(z, Math.min(width / (this.worldSize.W + 160), height / 340));
    return Math.max(this.dpr, Math.min(z, 4 * this.dpr));
  }

  private fitZoom(): void {
    const { width, height } = this.scale.gameSize;
    const z = this.targetZoom();
    const cam = this.cameras.main;
    cam.setSize(width, height);
    cam.setZoom(z);
    const vw = width / z, vh = height / z;
    const { W, H } = this.worldSize;
    // Let the camera roam a little past the level so the parallax abyss shows on wide screens.
    cam.setBounds(Math.min(-24, (W - vw) / 2), Math.min(-24, (H - vh) / 2), Math.max(W + 48, vw), Math.max(H + 48, vh));
    this.uiCam?.setSize(width, height);
    // Backdrop sits at screen centre with scrollFactor 0, sized to cover the zoomed view.
    for (const t of [this.backdrop, this.backdropNear]) t?.setPosition(width / 2, height / 2).setSize(vw + 4, vh + 4).setOrigin(0.5);
    this.vignette?.setPosition(width / 2, height / 2).setDisplaySize(width * 1.05, height * 1.05);
    this.danger?.setPosition(width / 2, height / 2).setDisplaySize(width * 1.05, height * 1.05);
  }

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

  override update(time: number, delta: number): void {
    this.t0 = time;
    this.ambient(delta);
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

  /** Purely cosmetic motion that keeps running while paused: water light, parallax, rays. */
  private ambient(delta: number): void {
    const cam = this.cameras.main;
    const still = getSettings().reducedMotion;
    const t = this.t0 / 1000;
    this.backdrop.setTilePosition(cam.scrollX * 0.25, cam.scrollY * 0.25);
    this.backdropNear.setTilePosition(cam.scrollX * 0.6 + (still ? 0 : t * 3), cam.scrollY * 0.6 - (still ? 0 : t * 5));
    if (this.caustics && !still) { this.caustics.tilePositionX += delta * 0.006; this.caustics.tilePositionY += delta * 0.0035; }
    if (!still) {
      this.rays.setAlpha(getSettings().theme === "dark" ? 0.7 + Math.sin(t * 0.6) * 0.15 : 0.3 + Math.sin(t * 0.6) * 0.06);
      this.rays.tilePositionX = Math.sin(t * 0.2) * 30 + cam.scrollX * 0.08;
    }
  }

  private finish(): void {
    this.ended = true;
    const result = resultOf(this.sim);
    const replay = this.recorder.finish();
    if (result.outcome === "cove" && !getSettings().reducedMotion) {
      this.burst(this.sim.player.x, this.sim.player.y, 0x5ef2a6, 40);
      this.cameras.main.zoomTo(this.cameras.main.zoom * 1.15, 700, "Sine.easeInOut");
    }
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
          if (!reduced) { cam.shake(160, 0.006); this.danger.setAlpha(0.55); }
          this.burst(e.x, e.y, 0xff6b6b, 18);
          break;
        case "shell": audio.play("shell", panOf(e.x)); this.burst(e.x, e.y, 0xffd9b0, 10); this.popText(px(e.x), px(e.y), "+1", "#FFE3C2"); break;
        case "gift": audio.play("gift", panOf(e.x)); haptic([20, 30, 20]); this.burst(e.x, e.y, 0x5ef2a6, 22); this.popText(px(e.x), px(e.y), "Gift!", "#8DFFC6"); break;
        case "trap": audio.play("trap", panOf(e.x)); if (e.kind === "mine") { this.burst(e.x, e.y, 0xffb547, 30); if (!reduced) cam.shake(220, 0.01); } break;
        case "pulse": audio.play("pulse", panOf(e.x)); this.addRipple(px(e.x), px(e.y), 0xffb547, 2); break;
        case "dash": audio.play("dash"); this.addRipple(px(this.sim.player.x), px(this.sim.player.y), 0x3ce7f0, 2); this.wake.explode(8); break;
        case "revive": this.tagUntilTick = this.sim.tick + 3 * TICK_HZ; audio.play("chime"); haptic([30, 40, 60]); break;
        case "downed": haptic(120); break;
        case "end": if (e.outcome === "cove") { audio.play("chime"); haptic([20, 40, 20, 40]); } break;
      }
    }
  }

  private popText(x: number, y: number, text: string, color: string): void {
    if (getSettings().reducedMotion) return;
    const t = this.add.text(x, y - 6, text, { fontFamily: "system-ui, sans-serif", fontSize: "8px", fontStyle: "700", color, stroke: "#03101c", strokeThickness: 2 })
      .setOrigin(0.5).setDepth(9).setResolution(this.cameras.main.zoom);
    this.world.add(t);
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 800, ease: "Cubic.out", onComplete: () => t.destroy() });
  }

  private burst(x: number, y: number, tint: number, n: number): void {
    if (getSettings().reducedMotion || getSettings().lowFx) n = Math.ceil(n / 4);
    this.splash.setParticleTint(tint);
    this.splash.explode(n, px(x), px(y));
    this.addRipple(px(x), px(y), tint, 1.5);
  }
  /** A small pill label with a pointer, drawn on the screen-space camera so it stays crisp at any zoom. */
  private makeTag(label: string, bg: number, fg: string): Phaser.GameObjects.Container {
    const d = this.pxRatio();
    const t = this.add.text(0, 0, label, { fontFamily: "Inter, system-ui, sans-serif", fontSize: `${Math.round(12 * d)}px`, fontStyle: "800", color: fg }).setOrigin(0.5).setLetterSpacing(Math.round(d));
    const w = t.width + 16 * d, hh = t.height + 4 * d;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(-w / 2, -hh / 2 + 2 * d, w, hh, hh / 2);
    g.fillStyle(bg, 1).fillRoundedRect(-w / 2, -hh / 2, w, hh, hh / 2);
    g.fillTriangle(-5 * d, hh / 2 - 1, 5 * d, hh / 2 - 1, 0, hh / 2 + 6 * d);
    const c = this.add.container(0, 0, [g, t]).setAlpha(0).setData("tip", hh / 2 + 6 * d);
    this.ui.add(c);
    return c;
  }
  private pxRatio(): number { return this.dpr; }
  private placeTag(tag: Phaser.GameObjects.Container, sx: number, sy: number, show: boolean, gap: number): void {
    const reduced = getSettings().reducedMotion;
    tag.setAlpha(tag.alpha + ((show ? 1 : 0) - tag.alpha) * 0.12);
    tag.setVisible(tag.alpha > 0.02);
    const bob = reduced ? 0 : Math.sin(this.t0 / 280) * 3 * this.pxRatio();
    tag.setPosition(sx, sy - gap - (tag.getData("tip") as number) + bob);
  }
  private addRipple(x: number, y: number, color: number, w = 1.5): void {
    if (this.rippleList.length < 24) this.rippleList.push({ x, y, r: 2, a: 0.8, color, w });
  }

  private render(alpha: number): void {
    const s = this.sim, sp = this.sprites;
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const reduced = getSettings().reducedMotion;
    const pxX = px(lerp(this.prev.x, s.player.x)), pxY = px(lerp(this.prev.y, s.player.y));
    const vx = s.player.x - this.prev.x, vy = s.player.y - this.prev.y;
    const moving = Math.abs(vx) + Math.abs(vy) > FP * 0.2;
    sp.player.setPosition(pxX, pxY);
    sp.player.setRotation((s.player.dir / 32) * Math.PI * 2);
    sp.player.setAlpha(s.player.iframes > 0 && (s.tick >> 2) % 2 ? 0.4 : 1);
    const skinTint = this.aurora ? Phaser.Display.Color.HSVToRGB(((s.tick / 240) % 1) * 0.35 + 0.4, 0.45, 1).color : this.baseTint;
    sp.player.setTint(s.player.tailwind > 0 ? 0x5ef2a6 : s.player.slow > 0 ? 0x8db3c7 : skinTint);
    // A gentle bob so the boat floats rather than slides.
    if (!reduced) sp.player.y += Math.sin(this.t0 / 260) * 0.6;
    this.playerLight.setPosition(pxX, pxY).setAlpha((getSettings().theme === "dark" ? 0.62 : 0.32) + Math.sin(this.t0 / 400) * 0.05);
    this.wake.emitting = moving && !getSettings().lowFx;
    this.youRing.setPosition(pxX, pxY).setScale(this.base("youring") * (reduced ? 1 : 1 + Math.sin(this.t0 / 380) * 0.05));
    if (!reduced) this.youRing.rotation += 0.006;
    if (moving) {
      const a = Math.atan2(vy, vx);
      let da = a - this.heading; da = Math.atan2(Math.sin(da), Math.cos(da));
      this.heading += da * 0.25;
    }
    this.youChev.setPosition(pxX + Math.cos(this.heading) * 17, pxY + Math.sin(this.heading) * 17).setRotation(this.heading)
      .setScale(this.base("chev")).setAlpha(this.youChev.alpha + ((moving ? 0.95 : 0) - this.youChev.alpha) * 0.15);
    // Camera looks slightly ahead of the boat.
    if (!reduced) {
      this.look.x += ((vx / FP) * 14 - this.look.x) * 0.05;
      this.look.y += ((vy / FP) * 14 - this.look.y) * 0.05;
      this.cameras.main.setFollowOffset(-this.look.x, -this.look.y);
    }
    s.enemies.forEach((e, i) => {
      const im = sp.enemies[i];
      if (!im) return;
      im.setPosition(px(e.x), px(e.y));
      if (e.kind === "snapper") { im.setFlipX(e.vx > 0); if (!reduced) im.setRotation(Math.sin(this.t0 / 120 + i) * 0.08); }
      if (e.kind === "lantern") {
        const phase = e.timer % 150;
        im.setScale(this.base("lantern") * (phase < 60 ? 1 + phase / 120 : 1));
        if (phase < 60 && phase % 2 === 0) this.ripples.lineStyle(2, 0xffb547, 1 - phase / 60).strokeCircle(px(e.x), px(e.y), phase * 2);
      }
      const l = this.lanternLights[i];
      if (l) l.setPosition(im.x, im.y);
    });
    s.traps.forEach((t, i) => {
      const im = sp.traps[i];
      if (!im) return;
      im.setVisible(!t.done);
      if (t.kind === "mine" && t.armed > 0) im.setTint((t.armed >> 2) % 2 ? 0xff6b6b : 0xffffff);
    });
    s.gifts.forEach((gf, i) => { const im = sp.gifts[i]; im?.setVisible(!gf.taken); (im?.getData("light") as Img | undefined)?.setVisible(!gf.taken); });
    s.shells.forEach((sh, i) => sp.shells[i]?.setVisible(!sh.taken));
    if (sp.ghost && this.ghostPts) {
      const i = Math.min(s.tick, this.ghostPts.length / 2 - 1) * 2;
      sp.ghost.setPosition(this.ghostPts[i] ?? 0, this.ghostPts[i + 1] ?? 0);
      if (s.tick * 2 >= this.ghostPts.length && sp.ghost.alpha > 0.2) sp.ghost.setAlpha(0.2);
    }
    // Shadows follow their owners, offset as if lit from the upper left.
    for (const { of, sh } of this.shadows) {
      sh.setVisible(of.visible).setPosition(of.x + 1.2, of.y + 2.6).setScale((sh.getData("sx") as number) * this.base("blob"), (sh.getData("sy") as number) * this.base("blob"));
    }
    // Kelp sways, and leans away from the boat when it brushes past.
    for (let i = 0; i < this.kelp.length; i++) {
      const k = this.kelp[i] as Kelp;
      const dx = k.im.x - pxX, dy = (k.im.y - 10) - pxY;
      const d = Math.hypot(dx, dy);
      const target = d < 18 ? Math.sign(dx || 1) * (18 - d) * 2.6 : 0;
      k.bend += (target - k.bend) * (target ? 0.25 : 0.05);
      k.im.setAngle(k.base + k.bend + (reduced ? 0 : Math.sin(this.t0 / 900 + i * 0.7) * 6));
    }
    // Ripples.
    this.ripples.clear();
    this.rippleList = this.rippleList.filter((r) => {
      r.r += 1.3; r.a -= 0.025;
      if (r.a <= 0) return false;
      this.ripples.lineStyle(r.w, r.color, r.a).strokeCircle(r.x, r.y, r.r);
      return true;
    });
    const cam = this.cameras.main;
    const sx = (sp.player.x - cam.worldView.x) * cam.zoom, sy = (sp.player.y - cam.worldView.y) * cam.zoom;
    this.placeTag(this.youTag, sx, sy, s.tick < this.tagUntilTick && s.outcome === "running", 20 * cam.zoom);
    if (this.ghostTag && sp.ghost) {
      const gx = (sp.ghost.x - cam.worldView.x) * cam.zoom, gy = (sp.ghost.y - cam.worldView.y) * cam.zoom;
      this.placeTag(this.ghostTag, gx, gy, s.tick > TICK_HZ && s.tick < 6 * TICK_HZ && sp.ghost.alpha > 0.3 && Math.hypot(gx - sx, gy - sy) > 60 * this.pxRatio(), 14 * cam.zoom);
    }
    if (this.fog) this.fog.setPosition(sx, sy).setDisplaySize(cam.width * 2.2, cam.width * 2.2);
    // Danger glow: flashes on a hit, breathes when down to one heart.
    const low = s.player.hp === 1 && !reduced ? 0.18 + Math.sin(this.t0 / 260) * 0.08 : 0;
    this.danger.setAlpha(Math.max(low, this.danger.alpha * 0.93));
    // Virtual stick (input is in CSS px; this camera draws device px).
    const st = this.input2.stick, d = this.dpr;
    this.stickGfx.clear();
    if (st.active) {
      this.stickGfx.fillStyle(0xffffff, 0.08).fillCircle(st.ox * d, st.oy * d, 56 * d).lineStyle(1.5 * d, 0xffffff, 0.35).strokeCircle(st.ox * d, st.oy * d, 56 * d);
      this.stickGfx.fillStyle(0x3ce7f0, 0.65).fillCircle(st.x * d, st.y * d, 22 * d);
    }
    this.input2.setPlayerScreen(sx / d, sy / d);
    // Danger: nearest snapper/lantern distance drives the music's danger layer.
    let near = Infinity;
    for (const e of s.enemies) if (e.kind !== "drifter") near = Math.min(near, Math.hypot(e.x - s.player.x, e.y - s.player.y) / FP);
    audio.setDanger(near < 120 ? 1 - near / 120 : 0);
    this.params.hooks.onHud({
      hp: Math.max(0, s.player.hp), shells: s.shellsTaken,
      secondsLeft: Math.max(0, Math.ceil((MAX_TICKS - s.tick) / TICK_HZ)), dashReady: s.player.dashCd === 0, outcome: s.outcome,
    });
  }
}
