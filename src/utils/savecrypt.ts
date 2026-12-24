/** Sealing for save files: the progress travels as a random-looking blob.
 *
 * Format: `MV1.` + base64url(salt ‖ tag ‖ ciphertext)
 *   - salt: 16 fresh random bytes, so two exports never look alike;
 *   - key: SHA-256(SECRET ‖ salt), keystream: SHA-256(key ‖ salt ‖ counter)
 *     XORed over the UTF-8 JSON — the file reads as noise, not as progress;
 *   - tag: first 16 bytes of SHA-256(macKey ‖ salt ‖ ciphertext), so a
 *     tampered or foreign file is rejected before anything is applied.
 *
 * A hand-rolled hash instead of WebCrypto because the desktop edition runs
 * over `file://`, where `crypto.subtle` is not guaranteed to exist.
 */

const MAGIC = 'MV1.';
const SECRET = 'low-water save file v1';

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const utf8 = new TextEncoder();

export function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const bits = data.length * 8;
  const padded = new Uint8Array((((data.length + 8) >> 6) + 1) * 64);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  view.setUint32(padded.length - 4, bits >>> 0);

  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];
    for (let i = 0; i < 64; i += 1) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) ov.setUint32(i * 4, h[i]);
  return out;
}

function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/** counter-mode keystream: SHA-256(key ‖ salt ‖ be32(block)) per32 bytes. */
function keystream(key: Uint8Array, salt: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let off = 0, block = 0; off < n; block += 1) {
    const counter = new Uint8Array([block >>> 24, (block >>> 16) & 255, (block >>> 8) & 255, block & 255]);
    const step = sha256(join(key, salt, counter));
    const take = Math.min(32, n - off);
    out.set(step.subarray(0, take), off);
    off += take;
  }
  return out;
}

function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(text: string): Uint8Array {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** Hide plain text inside a blob that looks like random noise. */
export function seal(plainText: string): string {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = sha256(join(utf8.encode(SECRET), salt));
  const plain = utf8.encode(plainText);
  const mask = keystream(key, salt, plain.length);
  const cipher = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i += 1) cipher[i] = plain[i] ^ mask[i];
  const mac = sha256(join(sha256(join(key, utf8.encode('mac'))), salt, cipher)).subarray(0, 16);
  return MAGIC + b64url(join(salt, mac, cipher));
}

/** Undo seal(). Null for anything that is not our file or fails its tag. */
export function open(sealed: string): string | null {
  const text = sealed.trim();
  if (!text.startsWith(MAGIC)) return null;
  let raw: Uint8Array;
  try {
    raw = unb64url(text.slice(MAGIC.length));
  } catch {
    return null;
  }
  if (raw.length < 32) return null;
  const salt = raw.subarray(0, 16);
  const tag = raw.subarray(16, 32);
  const cipher = raw.subarray(32);
  const key = sha256(join(utf8.encode(SECRET), salt));
  const expect = sha256(join(sha256(join(key, utf8.encode('mac'))), salt, cipher)).subarray(0, 16);
  let diff = 0;
  for (let i = 0; i < 16; i += 1) diff |= tag[i] ^ expect[i];
  if (diff !== 0) return null;
  const mask = keystream(key, salt, cipher.length);
  const plain = new Uint8Array(cipher.length);
  for (let i = 0; i < cipher.length; i += 1) plain[i] = cipher[i] ^ mask[i];
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    return null;
  }
}
