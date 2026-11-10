import type Phaser from "phaser";

/**
 * Baked, high-resolution environment art: the cave terrain (water floor, extruded rock with drop
 * shadows, rim light, moss and coral), the parallax abyss backdrop, light shafts and a vignette.
 * Everything is drawn once with Canvas 2D at R x world resolution, then shown at 1 / R.
 */
export interface LevelLike { cols: number; rows: number; solid: ArrayLike<number | boolean> }

const hash = (x: number, y: number, k = 0) => {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export interface Palette {
  floorTop: string; floorBottom: string; sand: string; speck: string;
  rockTop: string; rockBottom: string; rockSide: string; rim: string; moss: string; shadow: string;
  abyssTop: string; abyssBottom: string; ray: string;
}
export const PALETTES: Record<"dark" | "light", Palette> = {
  dark: {
    floorTop: "#0A2238", floorBottom: "#051424", sand: "rgba(90,170,200,0.07)", speck: "rgba(160,220,255,0.10)",
    rockTop: "#24577D", rockBottom: "#163B5C", rockSide: "#0A1F33", rim: "rgba(130,240,255,0.95)", moss: "rgba(80,220,170,0.35)", shadow: "rgba(0,4,10,0.75)",
    abyssTop: "#06182A", abyssBottom: "#01060D", ray: "rgba(140,230,255,1)",
  },
  light: {
    floorTop: "#9FD6E6", floorBottom: "#7FC2D6", sand: "rgba(255,245,215,0.35)", speck: "rgba(255,255,255,0.35)",
    rockTop: "#5C8FAA", rockBottom: "#3E6F8B", rockSide: "#294F66", rim: "rgba(235,255,255,0.8)", moss: "rgba(40,150,110,0.45)", shadow: "rgba(10,50,70,0.35)",
    abyssTop: "#6FB2C9", abyssBottom: "#3D7F99", ray: "rgba(255,255,240,1)",
  },
};

export function bakeTerrain(scene: Phaser.Scene, lvl: LevelLike, pal: Palette, R: number): void {
  const T = 16, W = lvl.cols * T, H = lvl.rows * T;
  for (const k of ["terrain", "floor"]) if (scene.textures.exists(k)) scene.textures.remove(k);
  // Two layers: the sea floor, and the rock above it, so light shafts and caustics can sit between.
  const fct = scene.textures.createCanvas("floor", Math.ceil(W * R), Math.ceil(H * R));
  const ct = scene.textures.createCanvas("terrain", Math.ceil(W * R), Math.ceil(H * R));
  if (!ct || !fct) return;
  let c = fct.getContext();
  c.scale(R, R);
  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= lvl.cols || y >= lvl.rows || !!lvl.solid[y * lvl.cols + x];

  // 1. Water floor: depth gradient, sandy light pools and drifting specks.
  const fl = c.createLinearGradient(0, 0, 0, H); fl.addColorStop(0, pal.floorTop); fl.addColorStop(1, pal.floorBottom);
  c.fillStyle = fl; c.fillRect(0, 0, W, H);
  for (let i = 0; i < (lvl.cols * lvl.rows) / 18; i++) {
    const x = hash(i, 1) * W, y = hash(i, 2) * H, r = 18 + hash(i, 3) * 46;
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, pal.sand); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = pal.speck;
  for (let i = 0; i < lvl.cols * lvl.rows * 1.2; i++) { c.beginPath(); c.arc(hash(i, 7) * W, hash(i, 8) * H, 0.25 + hash(i, 9) * 0.6, 0, Math.PI * 2); c.fill(); }
  // pebbles near rock bases
  for (let y = 0; y < lvl.rows; y++) for (let x = 0; x < lvl.cols; x++) {
    if (solid(x, y) || !solid(x, y - 1)) continue;
    for (let k = 0; k < 3; k++) if (hash(x, y, k) < 0.5) {
      c.fillStyle = `rgba(${pal === PALETTES.dark ? "70,120,150" : "230,240,235"},${0.25 + hash(x, y, k + 9) * 0.25})`;
      c.beginPath(); c.ellipse(x * T + hash(x, y, k + 3) * T, y * T + 2 + hash(x, y, k + 5) * 6, 0.8 + hash(x, y, k + 6), 0.6 + hash(x, y, k + 7) * 0.6, 0, 0, Math.PI * 2); c.fill();
    }
  }

  fct.refresh();
  c = ct.getContext();
  c.scale(R, R);
  // 2. Rock silhouette: merged, jittered blobs (radius = half a tile, so outlines curve).
  const rock = new Path2D();
  for (let y = 0; y < lvl.rows; y++) for (let x = 0; x < lvl.cols; x++) {
    if (!solid(x, y)) continue;
    const wob = (k: number) => (hash(x, y, k) - 0.5) * 1.6;
    const x0 = x * T - 1.6 + wob(1), y0 = y * T - 1.6 + wob(2), w = T + 3.2 + wob(3), h = T + 3.2 + wob(4);
    rock.roundRect(x0, y0, w, h, 8);
    // Extra lumps on exposed edges break up long straight runs.
    const open = [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([ax, ay]) => !solid(x + (ax as number), y + (ay as number)));
    for (const [ax, ay] of open) if (hash(x, y, 500 + (ax as number) * 3 + (ay as number)) < 0.55) {
      const r = 3 + hash(x, y, 510 + (ax as number)) * 4.5, along = (hash(x, y, 520 + (ay as number)) - 0.5) * 10;
      const cx = x * T + 8 + (ax as number) * (8 - r * 0.45) + (ay as number) * along, cy = y * T + 8 + (ay as number) * (8 - r * 0.45) + (ax as number) * along;
      rock.moveTo(cx + r, cy); rock.arc(cx, cy, r, 0, Math.PI * 2);
    }
  }
  // Offscreen helpers at device resolution. Edges are derived from the merged silhouette (mask
  // minus a shifted copy of itself), so there are no per-tile seams or grid lines anywhere.
  const mk = () => { const cv = document.createElement("canvas"); cv.width = ct.width; cv.height = ct.height; const x = cv.getContext("2d") as CanvasRenderingContext2D; x.scale(R, R); return [cv, x] as const; };
  const [maskCv, mc] = mk();
  mc.fillStyle = "#fff"; mc.fill(rock);
  /** Pixels of the rock within `d` px of an edge facing direction (dx, dy). */
  const edge = (dx: number, dy: number, d: number, color: string, steps = 1): HTMLCanvasElement => {
    const [cv, x] = mk();
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(maskCv, 0, 0);
    x.globalCompositeOperation = "destination-out";
    for (let k = 1; k <= steps; k++) x.drawImage(maskCv, (-dx * d * k * R) / steps, (-dy * d * k * R) / steps);
    x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, cv.width, cv.height);
    return cv;
  };
  const ring = (d: number, color: string): HTMLCanvasElement => {
    const [cv, x] = mk();
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(maskCv, 0, 0);
    x.globalCompositeOperation = "destination-out";
    for (let a = 0; a < 16; a++) x.drawImage(maskCv, Math.cos((a / 16) * Math.PI * 2) * d * R, Math.sin((a / 16) * Math.PI * 2) * d * R);
    x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, cv.width, cv.height);
    return cv;
  };
  const blit = (cv: HTMLCanvasElement, ox = 0, oy = 0, alpha = 1, glowColor?: string, glowBlur = 0) => {
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = alpha;
    if (glowColor) { c.shadowColor = glowColor; c.shadowBlur = glowBlur * R; }
    c.drawImage(cv, ox * R, oy * R); c.restore();
  };

  // 3. Soft drop shadow cast onto the floor (gives the cave real depth).
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.shadowColor = pal.shadow; c.shadowBlur = 10 * R; c.shadowOffsetX = 3 * R; c.shadowOffsetY = 6 * R;
  c.drawImage(maskCv, 0, 0); c.restore();
  // 4. Cliff face: the silhouette dropped by a few px in the side colour, then the top face over it.
  c.save(); c.translate(0, 4); c.fillStyle = pal.rockSide; c.fill(rock); c.restore();
  const top = c.createLinearGradient(0, 0, W * 0.35, H); top.addColorStop(0, pal.rockTop); top.addColorStop(1, pal.rockBottom);
  c.fillStyle = top; c.fill(rock);
  // 5. Surface detail clipped to the rock: large soft mottling and moss, no per-tile shapes.
  c.save(); c.clip(rock);
  for (let i = 0; i < (lvl.cols * lvl.rows) / 6; i++) {
    const x = hash(i, 401) * W, y = hash(i, 402) * H, r = 6 + hash(i, 403) * 22, light = hash(i, 404) < 0.5;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, light ? "rgba(255,255,255,0.06)" : "rgba(0,8,18,0.16)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  for (let y = 0; y < lvl.rows; y++) for (let x = 0; x < lvl.cols; x++) {
    if (!solid(x, y)) continue;
    const exposed = !solid(x, y + 1) || !solid(x + 1, y) || !solid(x - 1, y) || !solid(x, y - 1);
    if (exposed && hash(x, y, 60) < 0.5) {
      c.fillStyle = pal.moss;
      for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x * T + 8 + (hash(x, y, 70 + k) - 0.5) * 15, y * T + 8 + (hash(x, y, 80 + k) - 0.5) * 15, 0.6 + hash(x, y, 90 + k) * 1.4, 0, Math.PI * 2); c.fill(); }
    }
  }
  c.restore();
  // 6. Lighting from the upper left: a broad soft bevel, a darker lower-right edge, then a crisp
  //    bioluminescent rim hugging the whole outline.
  blit(edge(-1, -1, 5, "rgba(255,255,255,0.10)", 5));
  blit(edge(1, 1, 4, "rgba(0,6,14,0.35)", 4));
  blit(ring(1.5, pal.rim), 0, 0, 1, pal.rim, 6);
  blit(ring(1.5, pal.rim), 0, 0, 0.6, pal.rim, 12);
  blit(ring(0.5, "rgba(255,255,255,0.55)"), 0, 0, 0.5);
  // 7. Little anemones and starfish on rock edges facing open water.
  for (let y = 0; y < lvl.rows; y++) for (let x = 0; x < lvl.cols; x++) {
    if (!solid(x, y) || solid(x, y + 1) || hash(x, y, 99) > 0.16) continue;
    const ax = x * T + 3 + hash(x, y, 101) * 10, ay = y * T + 13;
    if (hash(x, y, 102) < 0.5) {
      const hue = hash(x, y, 103) < 0.5 ? "255,130,160" : "255,190,110";
      c.save(); c.shadowColor = `rgba(${hue},0.9)`; c.shadowBlur = 3 * R; c.strokeStyle = `rgba(${hue},0.95)`; c.lineWidth = 0.6;
      for (let k = 0; k < 7; k++) { const a = Math.PI + (k / 6) * Math.PI; c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo(ax + Math.cos(a) * 2, ay + Math.sin(a) * 1.5, ax + Math.cos(a) * 3.2, ay + Math.sin(a) * 3.2); c.stroke(); }
      c.restore();
    } else {
      c.save(); c.translate(ax, ay - 1); c.rotate(hash(x, y, 104) * Math.PI); c.fillStyle = "#FF9F6B";
      c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 1 : 2.6, a = (k / 10) * Math.PI * 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); c.restore();
    }
  }
  ct.refresh();
}

/** Seamless tile for the deep water around the level, scrolled with parallax. */
export function makeBackdrop(scene: Phaser.Scene, pal: Palette): void {
  const S = 512;
  for (const key of ["abyss", "abyss-near"]) if (scene.textures.exists(key)) scene.textures.remove(key);
  const ct = scene.textures.createCanvas("abyss", S, S);
  if (ct) {
    const c = ct.getContext();
    c.fillStyle = pal.abyssBottom; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 9; i++) { // distant rock silhouettes
      const x = hash(i, 201) * S, y = hash(i, 202) * S, r = 40 + hash(i, 203) * 90;
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        const g = c.createRadialGradient(x + dx, y + dy, r * 0.2, x + dx, y + dy, r); g.addColorStop(0, pal.abyssTop); g.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = g; c.globalAlpha = 0.55; c.beginPath(); c.arc(x + dx, y + dy, r, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
      }
    }
    for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(150,230,255,${0.06 + hash(i, 210) * 0.18})`; c.beginPath(); c.arc(hash(i, 211) * S, hash(i, 212) * S, 0.6 + hash(i, 213) * 1.4, 0, Math.PI * 2); c.fill(); }
    ct.refresh();
  }
  const near = scene.textures.createCanvas("abyss-near", S, S);
  if (near) {
    const c = near.getContext();
    for (let i = 0; i < 40; i++) {
      const x = hash(i, 220) * S, y = hash(i, 221) * S, r = 1.5 + hash(i, 222) * 3;
      const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(170,240,255,0.35)"); g.addColorStop(1, "rgba(170,240,255,0)");
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    near.refresh();
  }
}

/** Screen-space overlays: soft light shafts from the surface and an edge vignette. */
export function makeOverlays(scene: Phaser.Scene, pal: Palette): void {
  for (const key of ["rays", "vignette", "fogmask"]) if (scene.textures.exists(key)) scene.textures.remove(key);
  const rays = scene.textures.createCanvas("rays", 512, 512);
  if (rays) {
    const c = rays.getContext();
    for (let i = 0; i < 7; i++) {
      const x = 40 + hash(i, 301) * 432, w = 18 + hash(i, 302) * 50, sk = (hash(i, 303) - 0.5) * 160;
      const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, pal.ray.replace("1)", "0.5)")); g.addColorStop(0.55, pal.ray.replace("1)", "0.2)")); g.addColorStop(1, pal.ray.replace("1)", "0)"));
      c.filter = "blur(10px)";
      c.fillStyle = g; c.beginPath(); c.moveTo(x, -20); c.lineTo(x + w, -20); c.lineTo(x + w * 2.2 + sk, 512); c.lineTo(x - w * 0.6 + sk, 512); c.closePath(); c.fill();
      c.filter = "none";
    }
    rays.refresh();
  }
  const vig = scene.textures.createCanvas("vignette", 256, 256);
  if (vig) {
    const c = vig.getContext();
    const g = c.createRadialGradient(128, 128, 60, 128, 128, 182); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
    c.fillStyle = g; c.fillRect(0, 0, 256, 256); vig.refresh();
  }
  const fog = scene.textures.createCanvas("fogmask", 256, 256);
  if (fog) {
    const c = fog.getContext();
    const g = c.createRadialGradient(128, 128, 30, 128, 128, 128); g.addColorStop(0, "rgba(6,18,31,0)"); g.addColorStop(0.55, "rgba(6,18,31,0.55)"); g.addColorStop(1, "rgba(6,18,31,0.97)");
    c.fillStyle = g; c.fillRect(0, 0, 256, 256); fog.refresh();
  }
}

export { hash as worldHash };
