import type Phaser from "phaser";

/** All game art is drawn procedurally at boot (original, no external assets). */
export function makeTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const tex = (key: string, w: number, h: number, draw: () => void) => {
    g.clear(); draw(); g.generateTexture(key, w, h);
  };
  tex("player", 16, 16, () => { // little paper boat
    g.fillStyle(0xf2fbff, 1); g.fillTriangle(1, 9, 15, 9, 12, 14); g.fillTriangle(1, 9, 4, 14, 12, 14);
    g.fillStyle(0x3ce7f0, 1); g.fillTriangle(8, 1, 8, 9, 13, 8);
  });
  tex("ghost", 16, 16, () => {
    g.fillStyle(0x8db3c7, 0.9); g.fillTriangle(1, 9, 15, 9, 12, 14); g.fillTriangle(1, 9, 4, 14, 12, 14); g.fillTriangle(8, 1, 8, 9, 13, 8);
  });
  tex("drifter", 14, 14, () => { // jellyfish
    g.fillStyle(0xc58cff, 1); g.fillEllipse(7, 5, 12, 9);
    g.lineStyle(1.5, 0xc58cff, 0.8); for (let i = 0; i < 4; i++) g.lineBetween(3 + i * 2.7, 8, 2 + i * 3, 13);
  });
  tex("snapper", 16, 14, () => { // angular fish
    g.fillStyle(0xff6b6b, 1); g.fillTriangle(0, 7, 11, 1, 11, 13); g.fillTriangle(10, 7, 16, 2, 16, 12);
    g.fillStyle(0x030a14, 1); g.fillCircle(4, 6, 1.4);
  });
  tex("lantern", 14, 14, () => { // anglerfish lure
    g.fillStyle(0xffb547, 0.35); g.fillCircle(7, 7, 7); g.fillStyle(0xffb547, 1); g.fillCircle(7, 7, 3.5);
  });
  tex("urchin", 14, 14, () => {
    g.fillStyle(0x2a1f3d, 1); g.fillCircle(7, 7, 4); g.lineStyle(1.5, 0xff6b6b, 1);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.lineBetween(7, 7, 7 + Math.cos(a) * 7, 7 + Math.sin(a) * 7); }
  });
  tex("whirlpool", 32, 32, () => {
    g.lineStyle(2, 0x3ce7f0, 0.6); for (let r = 4; r < 16; r += 4) g.strokeCircle(16, 16, r);
  });
  tex("net", 16, 16, () => {
    g.lineStyle(1, 0xc9e6f2, 0.9); for (let i = 0; i <= 16; i += 4) { g.lineBetween(i, 0, i, 16); g.lineBetween(0, i, 16, i); }
  });
  tex("mine", 14, 14, () => {
    g.fillStyle(0x1b2a3a, 1); g.fillCircle(7, 7, 5); g.fillStyle(0xff6b6b, 1); g.fillCircle(7, 7, 1.8);
    g.lineStyle(2, 0x1b2a3a, 1); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; g.lineBetween(7, 7, 7 + Math.cos(a) * 7, 7 + Math.sin(a) * 7); }
  });
  tex("mending", 14, 14, () => { g.fillStyle(0x5ef2a6, 1); g.fillCircle(4.5, 5, 3.5); g.fillCircle(9.5, 5, 3.5); g.fillTriangle(1, 6, 13, 6, 7, 13); });
  tex("tailwind", 14, 14, () => { g.lineStyle(2, 0x5ef2a6, 1); g.lineBetween(1, 4, 11, 4); g.lineBetween(3, 8, 13, 8); g.lineBetween(1, 12, 9, 12); });
  tex("shell", 10, 10, () => { g.fillStyle(0xffd9b0, 1); g.fillTriangle(5, 1, 0, 9, 10, 9); g.lineStyle(1, 0xc99b6d, 1); g.lineBetween(5, 2, 3, 9); g.lineBetween(5, 2, 7, 9); });
  tex("cove", 28, 28, () => { g.fillStyle(0x5ef2a6, 0.18); g.fillCircle(14, 14, 14); g.lineStyle(2, 0x5ef2a6, 0.9); g.strokeCircle(14, 14, 10); });
  tex("dot", 6, 6, () => { g.fillStyle(0xffffff, 1); g.fillCircle(3, 3, 3); });
  tex("ring", 64, 64, () => { g.lineStyle(2, 0xffb547, 0.9); g.strokeCircle(32, 32, 30); });
  g.destroy();
}
