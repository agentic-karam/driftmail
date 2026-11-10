/** Run-length + base64url codec for input streams. No Buffer/btoa, so it is identical everywhere. */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function rleEncode(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < bytes.length) {
    const v = bytes[i] as number;
    let n = 1;
    while (i + n < bytes.length && bytes[i + n] === v) n++;
    out.push(v);
    let c = n; // LEB128 varint run length
    do {
      let b = c & 0x7f;
      c >>>= 7;
      if (c) b |= 0x80;
      out.push(b);
    } while (c);
    i += n;
  }
  return Uint8Array.from(out);
}

export function rleDecode(data: Uint8Array, maxLen: number): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    const v = data[i++] as number;
    let n = 0;
    let shift = 0;
    for (;;) {
      if (i >= data.length) throw new Error("truncated replay");
      const b = data[i++] as number;
      n |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
      if (shift > 21) throw new Error("bad varint");
    }
    if (out.length + n > maxLen) throw new Error("replay too long");
    for (let k = 0; k < n; k++) out.push(v);
  }
  return Uint8Array.from(out);
}

export function b64Encode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    s += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    if (b !== undefined) s += B64[(n >> 6) & 63]!;
    if (c !== undefined) s += B64[n & 63]!;
  }
  return s;
}

export function b64Decode(s: string): Uint8Array {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error("bad base64");
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}
