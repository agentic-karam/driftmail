import type Phaser from "phaser";

/**
 * All game art is drawn procedurally at boot with Canvas 2D (original, no external assets).
 * Every texture is rasterised at TEX_SCALE times its world size, so sprites stay sharp at the
 * camera zoom used on 1080p, 1440p and 4K screens. Sprites are shown at scale 1 / TEX_SCALE.
 */
export let TEX_SCALE = 4;
/** Pick the raster scale from the camera zoom so textures are never minified much (no shimmer). */
export function setTexScale(zoom: number): void { TEX_SCALE = Math.max(2, Math.min(8, Math.ceil(zoom))); }

type C = CanvasRenderingContext2D;
/** Raster scale each texture was drawn at; a sprite shows it at 1 / texScaleOf[key]. */
export const texScaleOf: Record<string, number> = {};
let cur = 4;

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: C) => void, scaleArg?: number): void {
  const scale = scaleArg ?? TEX_SCALE;
  cur = scale; texScaleOf[key] = scale;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const pad = 4; // room for glow
  const ct = scene.textures.createCanvas(key, Math.ceil((w + pad * 2) * scale), Math.ceil((h + pad * 2) * scale));
  if (!ct) return;
  const c = ct.getContext();
  c.save(); c.scale(scale, scale); c.translate(pad, pad);
  c.lineCap = "round"; c.lineJoin = "round";
  draw(c);
  c.restore();
  ct.refresh();
}

const glow = (c: C, color: string, blur: number) => { c.shadowColor = color; c.shadowBlur = blur * cur; };
const noGlow = (c: C) => { c.shadowBlur = 0; c.shadowColor = "transparent"; };

function boat(c: C, hull: string, hullShade: string, sail: string, sailShade: string): void {
  // Paper boat seen from above-front: two hull facets + a folded sail.
  c.beginPath(); c.moveTo(0.5, 9); c.lineTo(15.5, 9); c.lineTo(12.5, 14.5); c.lineTo(3.5, 14.5); c.closePath();
  const g = c.createLinearGradient(0, 9, 0, 15); g.addColorStop(0, hull); g.addColorStop(1, hullShade); c.fillStyle = g; c.fill();
  c.beginPath(); c.moveTo(0.5, 9); c.lineTo(8, 9); c.lineTo(3.5, 14.5); c.closePath(); c.fillStyle = "rgba(0,0,0,0.12)"; c.fill();
  c.beginPath(); c.moveTo(8, 0.5); c.lineTo(8, 9); c.lineTo(13.5, 8); c.closePath();
  const s = c.createLinearGradient(8, 0, 13, 9); s.addColorStop(0, sail); s.addColorStop(1, sailShade); c.fillStyle = s; c.fill();
  c.beginPath(); c.moveTo(8, 0.5); c.lineTo(8, 9); c.lineTo(4.5, 8); c.closePath(); c.fillStyle = sailShade; c.globalAlpha = 0.7; c.fill(); c.globalAlpha = 1;
  c.strokeStyle = "rgba(255,255,255,0.7)"; c.lineWidth = 0.4; c.beginPath(); c.moveTo(0.5, 9); c.lineTo(15.5, 9); c.stroke();
}

export function makeTextures(scene: Phaser.Scene): void {
  make(scene, "player", 16, 16, (c) => { glow(c, "rgba(140,245,255,1)", 4); boat(c, "#F7FDFF", "#BFDCEB", "#7FF3FA", "#20B9C8"); glow(c, "rgba(60,231,240,0.9)", 2); boat(c, "#F7FDFF", "#BFDCEB", "#7FF3FA", "#20B9C8"); });
  make(scene, "ghost", 16, 16, (c) => { glow(c, "rgba(197,220,255,0.8)", 2.5); c.globalAlpha = 0.85; boat(c, "#C9D8E6", "#8DA4BA", "#D5E3F0", "#9DB2C6"); });

  make(scene, "drifter", 14, 16, (c) => { // jellyfish: translucent bell + trailing tentacles
    glow(c, "rgba(197,140,255,0.9)", 3);
    const b = c.createRadialGradient(7, 3.5, 0.5, 7, 5, 7); b.addColorStop(0, "#F3E3FF"); b.addColorStop(0.5, "#C58CFF"); b.addColorStop(1, "rgba(140,80,230,0.55)");
    c.fillStyle = b; c.beginPath(); c.moveTo(1, 7); c.quadraticCurveTo(1, 0, 7, 0); c.quadraticCurveTo(13, 0, 13, 7);
    c.quadraticCurveTo(10, 8.5, 7, 7.2); c.quadraticCurveTo(4, 8.5, 1, 7); c.fill(); noGlow(c);
    c.strokeStyle = "rgba(220,180,255,0.85)"; c.lineWidth = 0.7;
    for (let i = 0; i < 5; i++) { const x = 2.5 + i * 2.25; c.beginPath(); c.moveTo(x, 7.4); c.bezierCurveTo(x - 1.2, 10, x + 1.2, 12, x - 0.4, 15.5); c.stroke(); }
    c.fillStyle = "rgba(255,255,255,0.75)"; c.beginPath(); c.ellipse(5, 2.6, 1.6, 0.8, -0.5, 0, Math.PI * 2); c.fill();
  });
  make(scene, "snapper", 18, 14, (c) => { // angular reef fish with fins and an eye
    glow(c, "rgba(255,107,107,0.6)", 2);
    const g = c.createLinearGradient(0, 1, 0, 13); g.addColorStop(0, "#FF9C8A"); g.addColorStop(1, "#D93F4B");
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 7); c.quadraticCurveTo(5, 0.5, 12, 3); c.lineTo(12, 11); c.quadraticCurveTo(5, 13.5, 0, 7); c.fill();
    c.beginPath(); c.moveTo(11, 7); c.lineTo(17.5, 1.5); c.lineTo(16, 7); c.lineTo(17.5, 12.5); c.closePath(); c.fill(); noGlow(c);
    c.fillStyle = "#FFE1D6"; c.beginPath(); c.moveTo(1.5, 8); c.lineTo(5, 8.6); c.lineTo(2.2, 9.6); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(4, 5.6, 1.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#06121F"; c.beginPath(); c.arc(3.6, 5.6, 0.9, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(120,20,30,0.45)"; c.lineWidth = 0.5; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(6 + i * 2, 3.8); c.lineTo(6.6 + i * 2, 10.2); c.stroke(); }
  });
  make(scene, "lantern", 14, 14, (c) => { // anglerfish lure
    const r = c.createRadialGradient(7, 7, 0, 7, 7, 7); r.addColorStop(0, "rgba(255,240,200,1)"); r.addColorStop(0.35, "rgba(255,181,71,0.95)"); r.addColorStop(1, "rgba(255,181,71,0)");
    c.fillStyle = r; c.beginPath(); c.arc(7, 7, 7, 0, Math.PI * 2); c.fill();
    glow(c, "#FFB547", 2); c.fillStyle = "#FFF6E0"; c.beginPath(); c.arc(7, 7, 2.2, 0, Math.PI * 2); c.fill();
  });
  make(scene, "urchin", 14, 14, (c) => {
    glow(c, "rgba(255,107,107,0.95)", 2.5);
    c.strokeStyle = "#FF9A9A"; c.lineWidth = 0.9;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, l = i % 2 ? 6.8 : 5.6; c.beginPath(); c.moveTo(7, 7); c.lineTo(7 + Math.cos(a) * l, 7 + Math.sin(a) * l); c.stroke(); }
    noGlow(c); const b = c.createRadialGradient(6, 6, 0.5, 7, 7, 4); b.addColorStop(0, "#6A4C8F"); b.addColorStop(1, "#24173A");
    c.fillStyle = b; c.beginPath(); c.arc(7, 7, 3.8, 0, Math.PI * 2); c.fill();
  });
  make(scene, "whirlpool", 32, 32, (c) => {
    for (let k = 0; k < 3; k++) {
      c.strokeStyle = `rgba(60,231,240,${0.75 - k * 0.2})`; c.lineWidth = 1.6 - k * 0.3; glow(c, "rgba(60,231,240,0.7)", 1.5);
      c.beginPath(); for (let t = 0; t < 14; t += 0.1) { const r = 1 + t * 1.05, a = t + k * 2.09; const x = 16 + Math.cos(a) * r, y = 16 + Math.sin(a) * r; if (t === 0) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke();
    }
    noGlow(c); const d = c.createRadialGradient(16, 16, 0, 16, 16, 6); d.addColorStop(0, "rgba(2,8,16,0.9)"); d.addColorStop(1, "rgba(2,8,16,0)"); c.fillStyle = d; c.beginPath(); c.arc(16, 16, 6, 0, Math.PI * 2); c.fill();
  });
  make(scene, "net", 16, 16, (c) => {
    // A sagging, irregular net (clipped to a soft blob, so it never reads as a hard square).
    c.save(); c.beginPath(); c.ellipse(8, 8, 8.2, 7.2, 0.3, 0, Math.PI * 2); c.clip();
    c.strokeStyle = "rgba(220,240,250,0.8)"; c.lineWidth = 0.5;
    for (let i = -2; i <= 18; i += 3) { c.beginPath(); c.moveTo(i, -1); c.bezierCurveTo(i + 2, 5, i - 1.5, 11, i + 1, 17); c.stroke(); c.beginPath(); c.moveTo(-1, i); c.bezierCurveTo(5, i + 1.8, 11, i - 1.2, 17, i + 1); c.stroke(); }
    c.restore();
    c.fillStyle = "#E8C77A"; for (const [x, y] of [[3, 2.5], [13.5, 4], [2.5, 12.5], [12.5, 14]] as const) { c.beginPath(); c.arc(x, y, 1.1, 0, Math.PI * 2); c.fill(); }
  });
  make(scene, "mine", 14, 14, (c) => {
    c.strokeStyle = "#5B6D80"; c.lineWidth = 1.3;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.5; c.beginPath(); c.moveTo(7 + Math.cos(a) * 4, 7 + Math.sin(a) * 4); c.lineTo(7 + Math.cos(a) * 6.6, 7 + Math.sin(a) * 6.6); c.stroke(); }
    const b = c.createRadialGradient(5.4, 5.2, 0.4, 7, 7, 5.2); b.addColorStop(0, "#7D90A6"); b.addColorStop(0.6, "#2A3A4D"); b.addColorStop(1, "#121C28");
    c.fillStyle = b; c.beginPath(); c.arc(7, 7, 5, 0, Math.PI * 2); c.fill();
    glow(c, "#FF6B6B", 2); c.fillStyle = "#FF6B6B"; c.beginPath(); c.arc(7, 7, 1.5, 0, Math.PI * 2); c.fill();
  });
  make(scene, "mending", 14, 14, (c) => {
    glow(c, "rgba(94,242,166,0.95)", 3);
    const g = c.createLinearGradient(0, 1, 0, 13); g.addColorStop(0, "#B6FFD9"); g.addColorStop(1, "#22C77A");
    c.fillStyle = g; c.beginPath(); c.moveTo(7, 12.5); c.bezierCurveTo(-1, 7, 2, 0.5, 7, 4); c.bezierCurveTo(12, 0.5, 15, 7, 7, 12.5); c.fill();
    noGlow(c); c.fillStyle = "rgba(255,255,255,0.7)"; c.beginPath(); c.ellipse(4.5, 4.6, 1.3, 0.8, -0.6, 0, Math.PI * 2); c.fill();
  });
  make(scene, "tailwind", 14, 14, (c) => {
    glow(c, "rgba(94,242,166,0.9)", 2.5); c.strokeStyle = "#7DFFC0"; c.lineWidth = 1.4;
    for (const [y, x0, x1] of [[3.5, 1, 11], [7, 3, 13], [10.5, 1, 9]] as const) { c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.arc(x1, y - 1.4, 1.4, Math.PI / 2, -Math.PI / 2, true); c.stroke(); }
  });
  make(scene, "shell", 10, 10, (c) => { // scallop with ridges and pearly sheen
    glow(c, "rgba(255,225,180,1)", 2.6);
    const g = c.createLinearGradient(0, 0, 0, 10); g.addColorStop(0, "#FFF3E6"); g.addColorStop(1, "#D9AE88");
    c.fillStyle = g; c.beginPath(); c.moveTo(5, 9.5); c.lineTo(0.6, 4.2); c.quadraticCurveTo(5, -1.6, 9.4, 4.2); c.closePath(); c.fill(); noGlow(c);
    c.strokeStyle = "rgba(170,105,55,0.6)"; c.lineWidth = 0.45; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(5, 9.3); c.lineTo(5 + i * 2, 1.6 + Math.abs(i) * 0.9); c.stroke(); }
    c.fillStyle = "#E8AE76"; c.fillRect(3.6, 8.6, 2.8, 1.2);
  });
  make(scene, "cove", 28, 28, (c) => {
    const g = c.createRadialGradient(14, 14, 0, 14, 14, 14); g.addColorStop(0, "rgba(94,242,166,0.55)"); g.addColorStop(0.6, "rgba(94,242,166,0.15)"); g.addColorStop(1, "rgba(94,242,166,0)");
    c.fillStyle = g; c.beginPath(); c.arc(14, 14, 14, 0, Math.PI * 2); c.fill();
    glow(c, "#5EF2A6", 2.5); c.strokeStyle = "#8DFFC6"; c.lineWidth = 1.4; c.beginPath(); c.arc(14, 14, 9.5, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 0.8; c.setLineDash([2, 2.2]); c.beginPath(); c.arc(14, 14, 6.5, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
  });
  // Particles and lights (smaller scale is plenty: they are soft).
  make(scene, "dot", 6, 6, (c) => { const g = c.createRadialGradient(3, 3, 0, 3, 3, 3); g.addColorStop(0, "#fff"); g.addColorStop(0.5, "rgba(255,255,255,0.8)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.beginPath(); c.arc(3, 3, 3, 0, Math.PI * 2); c.fill(); }, 4);
  make(scene, "bubble", 6, 6, (c) => { c.strokeStyle = "rgba(220,250,255,0.9)"; c.lineWidth = 0.5; c.beginPath(); c.arc(3, 3, 2.5, 0, Math.PI * 2); c.stroke(); c.fillStyle = "rgba(255,255,255,0.8)"; c.beginPath(); c.arc(2.1, 2, 0.6, 0, Math.PI * 2); c.fill(); }, Math.min(6, TEX_SCALE));
  make(scene, "blob", 32, 32, (c) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, "rgba(0,4,10,0.9)"); g.addColorStop(0.5, "rgba(0,4,10,0.45)"); g.addColorStop(1, "rgba(0,4,10,0)"); c.fillStyle = g; c.fillRect(0, 0, 32, 32); }, 2);
  make(scene, "light", 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(0.35, "rgba(255,255,255,0.18)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }, 2);
  // "This is you": a dashed cyan ring under the player's boat, and a chevron showing its heading.
  make(scene, "youring", 32, 32, (c) => { c.strokeStyle = "rgba(60,231,240,0.95)"; c.lineWidth = 1.6; c.setLineDash([4.2, 3.1]); c.beginPath(); c.arc(16, 16, 14, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); c.fillStyle = "rgba(60,231,240,0.12)"; c.beginPath(); c.arc(16, 16, 13, 0, Math.PI * 2); c.fill(); });
  make(scene, "chev", 10, 10, (c) => { c.fillStyle = "#3CE7F0"; c.beginPath(); c.moveTo(9.5, 5); c.lineTo(1, 0.8); c.lineTo(3.4, 5); c.lineTo(1, 9.2); c.closePath(); c.fill(); });
  make(scene, "ring", 64, 64, (c) => { c.strokeStyle = "rgba(255,181,71,0.9)"; c.lineWidth = 2; c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.stroke(); }, 2);
  make(scene, "kelp", 6, 22, (c) => {
    const g = c.createLinearGradient(0, 22, 0, 0); g.addColorStop(0, "#0E5A4A"); g.addColorStop(1, "#3FD39A");
    c.fillStyle = g; c.beginPath(); c.moveTo(2.4, 22); c.bezierCurveTo(-0.5, 15, 5.5, 9, 2.6, 0.5); c.bezierCurveTo(6.2, 7, 1.8, 14, 3.8, 22); c.closePath(); c.fill();
    c.fillStyle = "rgba(160,255,210,0.5)"; for (const y of [6, 11, 16]) { c.beginPath(); c.ellipse(3.8, y, 1.2, 0.6, 0.6, 0, Math.PI * 2); c.fill(); }
  }, Math.min(6, TEX_SCALE));
  make(scene, "coral", 10, 10, (c) => {
    c.strokeStyle = "#FF8FA3"; c.lineWidth = 1.1; glow(c, "rgba(255,120,150,0.6)", 1.2);
    const br = (x: number, y: number, a: number, l: number, d: number): void => { if (d === 0) return; const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); br(x2, y2, a - 0.5, l * 0.7, d - 1); br(x2, y2, a + 0.5, l * 0.7, d - 1); };
    br(5, 10, -Math.PI / 2, 3.6, 3);
  }, Math.min(6, TEX_SCALE));
}

/** Large, slow-moving caustic light pattern used as an additive overlay on the water. */
export function makeCaustics(scene: Phaser.Scene, seed: number): void {
  const size = 256;
  if (scene.textures.exists("caustics")) scene.textures.remove("caustics");
  const ct = scene.textures.createCanvas("caustics", size, size);
  if (!ct) return;
  const c = ct.getContext();
  let s = seed >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
  c.strokeStyle = "rgba(200,250,255,0.55)"; c.lineCap = "round";
  for (let i = 0; i < 70; i++) {
    const x = rnd() * size, y = rnd() * size, r = 10 + rnd() * 26;
    c.lineWidth = 0.8 + rnd() * 1.8;
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { // tile seamlessly
      c.beginPath(); c.ellipse(x + dx, y + dy, r, r * (0.6 + rnd() * 0.5), rnd() * Math.PI, 0, Math.PI * (0.8 + rnd() * 0.8)); c.stroke();
    }
  }
  ct.refresh();
}
