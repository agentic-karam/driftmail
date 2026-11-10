/** sfc32: small fast counter PRNG. Pure 32-bit integer ops, identical in every JS engine. */
export class Prng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  constructor(seed: number) {
    this.a = 0x9e3779b9;
    this.b = 0x243f6a88;
    this.c = 0xb7e15162;
    this.d = seed >>> 0;
    for (let i = 0; i < 15; i++) this.nextU32();
  }
  nextU32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }
  /** Integer in [0, n). */
  int(n: number): number {
    return this.nextU32() % n;
  }
  range(lo: number, hi: number): number {
    return lo + this.int(hi - lo + 1);
  }
  chance(per256: number): boolean {
    return (this.nextU32() & 255) < per256;
  }
  state(): [number, number, number, number] {
    return [this.a, this.b, this.c, this.d];
  }
}

/** FNV-1a over a string to a uint32 seed. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mixes integers into a running FNV-1a hash. */
export function mix(h: number, v: number): number {
  let x = h >>> 0;
  const n = v | 0;
  for (let i = 0; i < 4; i++) {
    x ^= (n >>> (i * 8)) & 0xff;
    x = Math.imul(x, 0x01000193);
  }
  return x >>> 0;
}
