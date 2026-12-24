import { DEFS, type Kind, type Side } from './defs';
import { FIRE, GROUND, INK, RAMP, WATER, u32, type Mat } from './palette';
import { TAU, hash, noise } from './util';

/** A row (or grid) of equally sized frames on one canvas. */
export interface Strip {
  c: HTMLCanvasElement;
  w: number;
  h: number;
  /** Anchor inside each frame. */
  ax: number;
  ay: number;
  n: number;
}

export const HEADINGS = 16;
export const headingFrame = (a: number, n = HEADINGS) => ((Math.round((a / TAU) * n) % n) + n) % n;

type Skin = Mat | 'team' | 'tiles' | 'slates';
const SKINS: Skin[] = ['team', 'tiles', 'slates', ...(Object.keys(RAMP) as Mat[])];
const TILED = 3;

export function sheet(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

/** How far the camera tips back: ground depth and height, per voxel. */
const K = 0.78;
const Z = 0.66;

/**
 * Tiny voxel model. Vehicles and buildings are boxes and cylinders in here,
 * then get rendered once per heading into flat pixel sprites.
 */
class Vox {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly d: Uint8Array;
  constructor(nx: number, ny: number, nz: number) {
    this.nx = nx;
    this.ny = ny;
    this.nz = nz;
    this.d = new Uint8Array(nx * ny * nz);
  }
  at(x: number, y: number, z: number) {
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return 0;
    return this.d[(z * this.ny + y) * this.nx + x];
  }
  /** x and y are centred on the model. */
  set(x: number, y: number, z: number, m: Skin | null) {
    const i = Math.floor(x + this.nx / 2);
    const j = Math.floor(y + this.ny / 2);
    const k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return;
    this.d[(k * this.ny + j) * this.nx + i] = m ? SKINS.indexOf(m) + 1 : 0;
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: Skin | null) {
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.set(x, y, z, m);
    return this;
  }
  cyl(cx: number, cy: number, r0: number, r1: number, z0: number, z1: number, m: Skin, band?: { m: Skin; at: [number, number][] }) {
    for (let z = z0; z < z1; z++) {
      const r = r0 + ((r1 - r0) * (z - z0)) / Math.max(1, z1 - z0 - 1);
      const skin = band?.at.some(([a, b]) => z >= a && z < b) ? band.m : m;
      for (let y = -Math.ceil(r); y <= r; y++)
        for (let x = -Math.ceil(r); x <= r; x++) if ((x + 0.5) ** 2 + (y + 0.5) ** 2 <= r * r + 0.3) this.set(cx + x, cy + y, z, skin);
    }
    return this;
  }
  /** Pitched roof with the ridge running along x. */
  gable(x0: number, x1: number, y0: number, y1: number, z0: number, rise: number, m: Skin) {
    const mid = (y0 + y1) / 2;
    const half = (y1 - y0) / 2;
    for (let y = y0; y < y1; y++) {
      const top = Math.round(rise * (1 - Math.abs(y + 0.5 - mid) / half));
      this.box(x0, x1, y, y + 1, z0, z0 + Math.max(1, top), m);
    }
    return this;
  }
  line(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, m: Skin) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)) * 2) || 1;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      const z = z0 + ((z1 - z0) * i) / n;
      for (let a = -r; a < r; a++) for (let b = -r; b < r; b++) for (let c = -r; c < r; c++) this.set(x + a + 0.5, y + b + 0.5, z + c + 0.5, m);
    }
    return this;
  }
}

const PACK = new Map<string, number>();
const pack = (hex: string) => {
  let v = PACK.get(hex);
  if (v === undefined) PACK.set(hex, (v = u32(hex)));
  return v;
};

const L = [-0.55, 0.12, 0.82];

function project(v: Vox, ang: number, out: Uint32Array, w: number, h: number, cx: number, cy: number, team: Side) {
  const ramps = SKINS.map((s) =>
    (s === 'team' ? RAMP[team === 0 ? 'player' : team === 1 ? 'enemy' : 'neutral'] : RAMP[s === 'tiles' ? 'brick' : s === 'slates' ? 'slate' : s]).map(pack),
  );
  const depth = new Float32Array(w * h).fill(-1e9);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  for (let z = 0; z < v.nz; z++) {
    for (let y = 0; y < v.ny; y++) {
      for (let x = 0; x < v.nx; x++) {
        const m = v.at(x, y, z);
        if (!m) continue;
        const gx = (v.at(x - 1, y, z) ? 1 : 0) - (v.at(x + 1, y, z) ? 1 : 0);
        const gy = (v.at(x, y - 1, z) ? 1 : 0) - (v.at(x, y + 1, z) ? 1 : 0);
        const up = v.at(x, y, z + 1);
        if (!gx && !gy && up && v.at(x + 1, y, z) && v.at(x, y + 1, z)) continue;
        const gz = up ? 0 : 1;
        const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
        const rx = (gx * ca - gy * sa) / len;
        const ry = (gx * sa + gy * ca) / len;
        const b = rx * L[0] + ry * L[1] + (gz / len) * L[2];
        let s = b > 0.9 ? 4 : b > 0.5 ? 3 : b > 0.04 ? 2 : b > -0.45 ? 1 : 0;
        if (m > 1 && m <= TILED && s > 0 && (y % 4 === 0 || ((x + (y & 4)) % 7 === 0 && y % 4 < 2))) s--;
        const col = ramps[m - 1][s];
        for (let q = 0; q < 8; q++) {
          const px = x - v.nx / 2 + (q & 1 ? 0.75 : 0.25);
          const py = y - v.ny / 2 + (q & 2 ? 0.75 : 0.25);
          const pz = z + (q & 4 ? 0.75 : 0.25);
          const wx = px * ca - py * sa;
          const wy = px * sa + py * ca;
          const sx = Math.floor(cx + wx);
          const sy = Math.floor(cy + wy * K - pz * Z);
          if (sx < 1 || sy < 1 || sx >= w - 1 || sy >= h - 1) continue;
          const i = sy * w + sx;
          const d = wy * Z + pz * K;
          if (d > depth[i]) {
            depth[i] = d;
            out[i] = col;
          }
        }
      }
    }
  }
}

/** One-pixel dark rim, so units read against sand, mud and water alike. */
function rim(buf: Uint32Array, w: number, h: number) {
  const ink = pack(INK);
  const src = buf.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (src[i]) continue;
      if ((x > 0 && src[i - 1]) || (x < w - 1 && src[i + 1]) || (y > 0 && src[i - w]) || (y < h - 1 && src[i + w])) buf[i] = ink;
    }
}

function blit(c: HTMLCanvasElement, buf: Uint32Array, x: number, y: number, w: number, h: number) {
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(buf.buffer as ArrayBuffer), w, h), x, y);
}

function strip(v: Vox | Vox[], n: number, w: number, h: number, ay: number, team: Side, turn = 0): Strip {
  const rows = Array.isArray(v) ? v : [v];
  const c = sheet(w * n, h * rows.length);
  rows.forEach((m, r) => {
    for (let i = 0; i < n; i++) {
      const buf = new Uint32Array(w * h);
      project(m, (i / n) * TAU + turn, buf, w, h, w / 2, ay, team);
      rim(buf, w, h);
      blit(c, buf, i * w, r * h, w, h);
    }
  });
  return { c, w, h, ax: w / 2, ay, n };
}

/** Flat cast shadow, thrown to the south-east. */
function castShadow(v: Vox): Strip {
  const w = v.nx + Math.ceil(v.nz * 0.55) + 6;
  const h = Math.ceil(v.ny * K) + Math.ceil(v.nz * 0.3) + 6;
  const ax = v.nx / 2 + 2;
  const ay = (v.ny * K) / 2 + 2;
  const buf = new Uint32Array(w * h);
  const dark = u32('#120f1a', 96);
  for (let z = 0; z < v.nz; z++)
    for (let y = 0; y < v.ny; y++)
      for (let x = 0; x < v.nx; x++) {
        if (!v.at(x, y, z)) continue;
        for (let q = 0; q < 2; q++) {
          const sx = Math.floor(ax + x - v.nx / 2 + 0.5 + (z + q * 0.5) * 0.55);
          const sy = Math.floor(ay + (y - v.ny / 2 + 0.5) * K + (z + q * 0.5) * 0.28);
          if (sx >= 0 && sy >= 0 && sx < w && sy < h) buf[sy * w + sx] = dark;
        }
      }
  const c = sheet(w, h);
  blit(c, buf, 0, 0, w, h);
  return { c, w, h, ax, ay, n: 1 };
}

const charred = new Map<Strip, Strip>();
/** A burnt-out copy, for wrecks. */
export function burnt(s: Strip): Strip {
  let out = charred.get(s);
  if (!out) {
    const c = sheet(s.c.width, s.c.height);
    const g = c.getContext('2d')!;
    g.drawImage(s.c, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(26,20,28,.74)';
    g.fillRect(0, 0, c.width, c.height);
    charred.set(s, (out = { ...s, c }));
  }
  return out;
}

// ------------------------------------------------------------------ models

function tracks(v: Vox, half: number, y0: number, wide: number, high: number) {
  for (const s of [-1, 1]) {
    const a = s < 0 ? -y0 - wide : y0;
    v.box(-half, half, a, a + wide, 0, high, 'track');
    v.box(-half, -half + 1, a, a + wide, 0, 1, null).box(half - 1, half, a, a + wide, 0, 1, null);
    for (let x = -half + 2; x < half - 1; x += 3) v.box(x, x + 1, s < 0 ? a : a + wide - 1, s < 0 ? a + 1 : a + wide, 1, 2, 'steel');
  }
}

function crawlerHull() {
  const v = new Vox(20, 16, 8);
  tracks(v, 9, 4, 3, 4);
  v.box(-8, 7, -4, 4, 1, 5, 'team').box(7, 8, -4, 4, 1, 3, 'team');
  v.box(-8, -4, -3, 3, 5, 6, 'steel');
  return v;
}
function crawlerGun() {
  const v = new Vox(28, 12, 8);
  v.box(-4, 3, -3, 3, 0, 3, 'team').box(3, 4, -2, 2, 0, 3, 'team').box(-3, 0, -2, 1, 3, 4, 'rust');
  v.box(4, 12, -1, 1, 1, 2, 'steel').box(11, 13, -1, 1, 1, 3, 'steel');
  return v;
}
function skimmerHull() {
  const v = new Vox(22, 16, 12);
  for (let x = -9; x < 9; x++) {
    const w = x > 4 ? 6 - (x - 4) * 0.9 : 6;
    v.box(x, x + 1, -Math.round(w), Math.round(w), 0, 2, 'track');
    if (x > -9 && x < 8) v.box(x, x + 1, -Math.round(w) + 1, Math.round(w) - 1, 2, 4, 'team');
  }
  v.box(-1, 4, -2, 2, 4, 6, 'glass').box(-2, 0, -2, 2, 4, 6, 'steel');
  v.box(-9, -7, -5, 5, 4, 11, 'steel').box(-9, -7, -3, 3, 5, 10, 'track');
  return v;
}
function skimmerGun() {
  const v = new Vox(18, 6, 4);
  v.box(-1, 2, -1, 1, 0, 2, 'steel').box(2, 7, 0, 1, 1, 2, 'steel');
  return v;
}
function mortarBody() {
  const v = new Vox(24, 16, 18);
  tracks(v, 8, 4, 2, 4);
  v.box(-8, 8, -4, 4, 2, 5, 'team').box(4, 8, -4, 4, 5, 8, 'team').box(7, 8, -3, 3, 6, 8, 'glass');
  v.box(-7, 3, -3, 3, 5, 6, 'steel');
  v.line(-5, 0, 6, 3, 0, 14, 1.5, 'steel').line(1, 0, 12, 4, 0, 15, 2, 'track');
  return v;
}
function striderBody(phase: number) {
  const v = new Vox(30, 28, 22);
  let k = 0;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      // Diagonal legs move together.
      const swing = phase * TAU + (sx * sy > 0 ? 0 : Math.PI);
      const step = Math.sin(swing) * 2.6;
      const lift = Math.max(0, Math.cos(swing)) * 2.4;
      const kx = sx * 9 + step * 0.5;
      const ky = sy * 8;
      v.line(sx * 4, sy * 3, 13, kx, ky, 11 + lift, 1, 'steel');
      v.line(kx, ky, 11 + lift, sx * 10 + step, sy * 9, 1 + lift, 1, 'steel');
      v.box(Math.round(sx * 10 + step) - 2, Math.round(sx * 10 + step) + 2, sy * 9 - 2, sy * 9 + 2, Math.round(lift), Math.round(lift) + 1, 'track');
      k++;
    }
  v.box(-7, 7, -5, 5, 12, 18, 'team').box(-6, 6, -4, 4, 18, 19, 'team').box(-8, -6, -3, 3, 13, 17, 'track');
  return v;
}
function striderGun() {
  const v = new Vox(34, 14, 8);
  v.box(-4, 4, -4, 4, 0, 4, 'team').box(4, 5, -2, 2, 1, 3, 'lamp').box(-3, 1, -2, 2, 4, 5, 'steel');
  v.box(3, 14, -5, -3, 1, 3, 'steel').box(3, 14, 3, 5, 1, 3, 'steel').box(13, 15, -5, -3, 1, 3, 'track').box(13, 15, 3, 5, 1, 3, 'track');
  return v;
}
function gunboatHull() {
  const v = new Vox(48, 20, 24);
  for (let x = -21; x < 21; x++) {
    const w = Math.max(1, Math.round(x > 7 ? 7 - (x - 7) * 0.48 : x < -17 ? 6 : 7));
    const top = x > 14 ? 6 : 5;
    v.box(x, x + 1, -w, w, 0, 2, 'track').box(x, x + 1, -w, w, 2, top, 'steel').box(x, x + 1, -w, w, 3, 4, 'team');
    if (w > 2) v.box(x, x + 1, -w + 1, w - 1, top - 1, top, 'wood');
  }
  v.box(-9, 0, -4, 4, 5, 11, 'plaster').box(-10, 1, -5, 5, 11, 12, 'team').box(0, 1, -3, 3, 7, 10, 'glass').box(-7, -2, 4, 5, 7, 10, 'glass');
  v.cyl(-14, 0, 2.8, 2.4, 5, 16, 'track', { m: 'team', at: [[11, 14]] }).box(-5, -4, 0, 1, 12, 20, 'steel');
  return v;
}
function gunboatGun() {
  const v = new Vox(34, 14, 8);
  v.cyl(0, 0, 4.4, 3.6, 0, 4, 'team').box(-2, 1, -1, 1, 4, 5, 'steel').box(3, 14, -1, 1, 1, 3, 'steel').box(13, 15, -1, 1, 1, 3, 'track');
  return v;
}
function mineModel(r: number) {
  const n = r * 2 + 8;
  const v = new Vox(n, n, n);
  for (let z = 0; z < n; z++)
    for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) if ((x + 0.5) ** 2 + (y + 0.5) ** 2 + (z - r + 0.5) ** 2 < r * r) v.set(x, y, z, z > r * 1.5 ? 'team' : 'steel');
  for (const [x, y, z] of [
    [r, 0, r],
    [-r - 1, 0, r],
    [0, r, r],
    [0, -r - 1, r],
    [0, 0, r * 2],
  ])
    v.box(x, x + 1, y, y + 1, z, z + (z > r ? 2 : 1), 'track');
  return v;
}
/** A stretch of causeway, half dry road and half still being filled. */
function dykeModel() {
  const v = new Vox(30, 24, 10);
  for (let z = 0; z < 6; z++) v.box(-12 + z, 12 - z, -9 + z, 9 - z, z, z + 1, z === 5 ? 'road' : 'turf');
  v.box(-10, 10, -3, 3, 5, 6, 'road');
  return v;
}
function postBase() {
  const v = new Vox(18, 20, 6);
  v.cyl(0, 0, 8.4, 8.4, 0, 3, 'bags').cyl(0, 0, 8.4, 7.4, 3, 5, 'bags').cyl(0, 0, 5.6, 5.6, 0, 5, 'stone');
  for (let a = 0; a < 12; a++) v.set(Math.cos((a / 12) * TAU) * 7.6, Math.sin((a / 12) * TAU) * 7.6, 4, 'wood');
  return v;
}
function postGun() {
  const v = new Vox(30, 12, 8);
  v.cyl(0, 0, 5, 3.6, 0, 4, 'team').box(-2, 1, -1, 1, 4, 5, 'steel');
  v.box(3, 13, -1, 1, 1, 3, 'steel').box(12, 14, -1, 1, 1, 3, 'track');
  return v;
}
function dredgerBody() {
  const v = new Vox(84, 46, 44);
  for (const s of [-1, 1]) {
    const a = s < 0 ? -19 : 10;
    v.box(-28, 24, a, a + 9, 1, 9, 'track').box(-26, 22, a, a + 9, 0, 1, 'track').box(-26, 22, a + 1, a + 8, 9, 10, 'rust');
    for (let x = -25; x < 20; x += 7) v.box(x, x + 4, s < 0 ? a : a + 8, s < 0 ? a + 1 : a + 9, 2, 7, 'steel');
  }
  v.box(-28, 20, -10, 10, 5, 15, 'steel').box(-28, 20, -11, 11, 12, 15, 'team');
  v.box(-25, -3, -8, 8, 15, 25, 'rust').box(-25, -3, -9, 9, 24, 26, 'team');
  for (let x = -23; x < -5; x += 5) v.box(x, x + 3, 7, 8, 18, 22, 'lamp').box(x, x + 3, -8, -7, 18, 22, 'lamp');
  v.cyl(-19, 0, 4, 3.4, 26, 41, 'track', { m: 'team', at: [[34, 38]] }).cyl(-10, 0, 3, 2.6, 26, 36, 'track', { m: 'team', at: [[31, 33]] });
  // Bucket chain reaching over the bow.
  v.line(10, 0, 24, 38, 0, 3, 3, 'rust');
  for (let i = 0; i <= 7; i++) {
    const x = 11 + i * 3.8;
    const z = 27 - i * 2.9;
    v.box(Math.round(x) - 1, Math.round(x) + 2, -5, 5, Math.round(z) - 1, Math.round(z) + 2, i % 2 ? 'steel' : 'track');
  }
  v.line(6, -8, 15, 14, -4, 32, 1, 'steel').line(6, 8, 15, 14, 4, 32, 1, 'steel').box(13, 15, -5, 5, 31, 33, 'steel');
  v.line(14, 0, 32, 30, 0, 12, 0.6, 'track');
  return v;
}
function dredgerGun() {
  const v = new Vox(32, 16, 8);
  v.box(-5, 5, -5, 5, 0, 5, 'team').box(-3, 2, -3, 3, 5, 6, 'steel');
  v.box(5, 15, -4, -2, 1, 3, 'steel').box(5, 15, 2, 4, 1, 3, 'steel');
  return v;
}

function station() {
  const v = new Vox(52, 64, 60);
  v.box(-21, 5, -16, 14, 0, 13, 'plaster');
  v.box(-21, 5, 13, 14, 0, 2, 'stone').box(-10, -5, 13, 14, 0, 9, 'wood').box(-9, -6, 13, 14, 5, 8, 'glass');
  v.box(-19, -14, 13, 14, 5, 10, 'glass').box(-2, 3, 13, 14, 5, 10, 'glass');
  v.gable(-23, 7, -20, 18, 13, 13, 'tiles').box(-16, -13, -8, -5, 18, 31, 'stone').box(-15, -14, -7, -6, 31, 32, 'track');
  // The light: white tower with painted bands, glass lantern, slate cap.
  v.cyl(14, -6, 8.4, 6, 0, 38, 'plaster', { m: 'team', at: [[6, 14], [22, 30]] });
  v.box(12, 16, 1, 3, 0, 7, 'wood');
  v.cyl(14, -6, 8, 8, 38, 40, 'steel').cyl(14, -6, 4.6, 4.6, 40, 46, 'glass').cyl(14, -6, 2.4, 2.4, 41, 45, 'lamp');
  v.box(13, 15, -2, -1, 41, 45, 'lamp').cyl(14, -6, 6.2, 1, 46, 52, 'slate').box(13, 15, -7, -5, 52, 54, 'team');
  v.box(8, 13, 16, 21, 0, 5, 'wood').box(14, 19, 18, 23, 0, 4, 'wood').box(10, 14, 17, 20, 5, 8, 'wood').cyl(4, 24, 2.6, 2.6, 0, 6, 'rust').cyl(-1, 26, 2.6, 2.6, 0, 6, 'rust');
  v.box(-22, -12, 24, 27, 0, 3, 'bags').box(-21, -13, 24, 27, 3, 5, 'bags').box(-24, -21, 18, 27, 0, 3, 'bags');
  return v;
}
function pumphouse() {
  const v = new Vox(52, 64, 56);
  v.box(-23, 8, -20, 16, 0, 17, 'brick').box(-23, 8, 15, 16, 0, 2, 'stone');
  for (let i = 0; i < 4; i++) {
    const x = -21 + i * 7;
    v.box(x, x + 4, 15, 16, 5, 13, 'lamp').box(x + 1, x + 3, 15, 16, 13, 14, 'lamp');
  }
  // Two low ridges with a glazed strip along each.
  v.gable(-24, 9, -22, -2, 17, 8, 'slates').gable(-24, 9, -2, 18, 17, 8, 'slates');
  v.box(-20, 5, 2, 4, 22, 24, 'glass').box(-20, 5, -18, -16, 22, 24, 'glass');
  v.cyl(17, -20, 5, 3.6, 0, 48, 'brick', { m: 'team', at: [[37, 44]] }).cyl(17, -7, 4.4, 3.2, 0, 36, 'brick', { m: 'team', at: [[27, 32]] });
  v.cyl(16, 13, 8, 8, 0, 14, 'team').cyl(16, 13, 8.5, 8.5, 5, 6, 'steel').cyl(16, 13, 8.5, 8.5, 11, 12, 'steel').cyl(16, 13, 6, 4, 14, 16, 'steel');
  v.line(7, 9, 8, 14, 11, 8, 1.5, 'steel').line(-15, 16, 4, -15, 28, 1, 2, 'steel').line(-5, 16, 4, -5, 28, 1, 2, 'steel');
  v.box(-20, 1, 26, 30, 0, 3, 'rust').box(12, 20, 23, 28, 0, 5, 'rust');
  return v;
}
function works() {
  const v = new Vox(36, 44, 30);
  for (const [x0, x1, y0, y1, m] of [
    [-16, -2, 1, 10, 'glass'],
    [-16, -2, 11, 20, 'salt'],
    [0, 15, 9, 20, 'glass'],
  ] as [number, number, number, number, Skin][]) {
    v.box(x0, x1, y0, y1, 0, 2, 'wood').box(x0 + 1, x1 - 1, y0 + 1, y1 - 1, 1, 2, null).box(x0 + 1, x1 - 1, y0 + 1, y1 - 1, 0, 1, m);
  }
  v.box(-14, 1, -18, -3, 0, 9, 'wood').box(-8, -4, -4, -3, 0, 6, 'track').gable(-16, 3, -21, -1, 9, 8, 'slates');
  v.cyl(9, -5, 6.5, 0.8, 0, 9, 'salt').cyl(11, 4, 3.4, 0.6, 0, 4, 'salt');
  v.box(14, 15, -17, -16, 0, 30, 'steel');
  return v;
}
/** Trodden, stained ground around a building. */
function yard(w: number, h: number, seed: number): Strip {
  const c = sheet(w, h);
  const buf = new Uint32Array(w * h);
  const cols = [GROUND.road[1], GROUND.road[2], GROUND.road[3], GROUND.sand[2]].map(pack);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = Math.abs(x - w / 2 + 0.5) / (w / 2);
      const dy = Math.abs(y - h / 2 + 0.5) / (h / 2);
      const d = Math.pow(dx ** 4 + dy ** 4, 0.25) + (noise(x / 5, y / 5, seed) - 0.5) * 0.36;
      if (d > 0.9 || (d > 0.8 && ((x + y) & 1) === 0)) continue;
      buf[y * w + x] = cols[Math.min(3, Math.floor(noise(x / 4, y / 3, seed + 3) * 3.4 + (d > 0.7 ? 0.8 : 0)))];
    }
  blit(c, buf, 0, 0, w, h);
  return { c, w, h, ax: w / 2, ay: h / 2, n: 1 };
}
function kirk() {
  const v = new Vox(40, 44, 48);
  v.box(-15, 0, -18, -3, 0, 40, 'stone').box(-10, -5, -4, -3, 22, 32, 'track').box(-10, -5, -4, -3, 0, 9, 'track').box(-13, -2, -16, -5, 12, 48, null);
  v.box(0, 17, -17, -14, 0, 18, 'stone').box(0, 17, 0, 3, 0, 12, 'stone').box(14, 17, -17, 3, 0, 22, 'stone');
  for (const x of [3, 9]) v.box(x, x + 3, 0, 3, 3, 10, null).box(x, x + 3, -17, -14, 5, 14, null);
  v.box(14, 17, -9, -5, 6, 16, null);
  // Broken wall tops.
  for (let y = 0; y < v.ny; y++)
    for (let x = 0; x < v.nx; x++) {
      const cut = 40 - noise(x / 4, y / 4, 91) * 22;
      const nave = x >= 20;
      for (let z = Math.floor(nave ? cut * 0.55 : cut); z < v.nz; z++) v.d[(z * v.ny + y) * v.nx + x] = 0;
    }
  for (const [x, y] of [
    [-12, 6],
    [-6, 9],
    [-13, 13],
    [6, 10],
    [11, 14],
    [0, 15],
  ])
    v.box(x, x + 3, y, y + 1, 0, 5, 'stone');
  return v;
}
function wreck() {
  const v = new Vox(44, 34, 20);
  v.line(-17, 0, 1, 16, 0, 1, 1.5, 'wood');
  for (let x = -16; x < 15; x += 4) {
    const w = 8 * Math.sqrt(Math.max(0, 1 - ((x - 1) / 19) ** 2));
    const tall = 5 + hash(x + 40, 3, 7) * 9;
    for (const s of [-1, 1]) for (let a = 0; a < 1; a += 0.05) if (a * 14 < tall) v.box(x, x + 1, Math.round(s * w * Math.sin(a * 1.6)), Math.round(s * w * Math.sin(a * 1.6)) + 1, Math.round(1 + a * 14), Math.round(1 + a * 14) + 2, 'wood');
  }
  v.box(-14, 6, 6, 8, 2, 7, 'wood').box(-10, -2, 7, 8, 6, 10, 'rust').line(15, 0, 1, 19, 0, 15, 1, 'wood').line(-6, 0, 2, -9, 2, 18, 1, 'wood');
  return v;
}
function boulder(seed: number, r: number) {
  const v = new Vox(r * 2 + 4, r * 2 + 6, r * 2);
  for (let z = 0; z < v.nz; z++)
    for (let y = 0; y < v.ny; y++)
      for (let x = 0; x < v.nx; x++) {
        const dx = (x - v.nx / 2) / r;
        const dy = (y - v.ny / 2) / (r * 1.1);
        const dz = z / (r * 1.15);
        const n = noise(x / 3.5 + seed * 9, y / 3.5 + z / 4, seed);
        if (dx * dx + dy * dy + dz * dz < 0.62 + n * 0.62) v.d[(z * v.ny + y) * v.nx + x] = SKINS.indexOf('stone') + 1;
      }
  return v;
}

const PAINT: Record<string, string> = { c: '#e7ddbe', C: '#b0ab9f', k: '#54464a', o: '#f3a53a', O: '#fff1ac', r: '#d8602f', s: '#8b9194', S: '#bfc4bd', d: '#3d4049', b: '#c7821c', g: '#6b9a4c', G: '#a5b769' };
/** A flat picture plotted by hand, outlined like everything else. */
export function picture(rows: string[]): Strip {
  const w = Math.max(...rows.map((r) => r.length)) + 2;
  const h = rows.length + 2;
  const buf = new Uint32Array(w * h);
  rows.forEach((r, y) => [...r].forEach((k, x) => k !== '.' && (buf[(y + 1) * w + x + 1] = pack(PAINT[k]))));
  rim(buf, w, h);
  const c = sheet(w, h);
  blit(c, buf, 0, 0, w, h);
  return { c, w, h, ax: w >> 1, ay: h >> 1, n: 1 };
}
export const PICTURES = {
  gunboat: ['..........k...............', '..........k...............', '....dd....k...............', '....oo...ccccc............', '....dd...cSdSc............', '....dd..ooooooo...oo......', '....dd..cSdSdSc..oooo.....', '.bbbbbbbbbbbbbbbboooodddd.', 'ssssssssssssssssssssssss..', 'oooooooooooooooooooooooo..', '.sssssssssssssssssssss....', '..dddddddddddddddddddd....', '....dddddddddddddddd......'],
flare: ['........o........', '...o....o....o...', '....o...O...o....', '.....o.OOO.o.....', '......OOOOO......', 'ooooOOOOOOOOOoooo', '......OOOOO......', '.....o.OOO.o.....', '....o...O...o....', '...o....o....o...', '........C........', '.........C.......', '.........CC......', '..........CC.....', '...........k.....'],
  mend: ['............ss......', '...........ss.......', '...........ss...s...', '...........sss.ss...', '...........SSSSSs...', '..........SSSSs.....', '.........SSs........', '........SSs....gg...', '.......SSs.....gg...', '......SSs....gggggg.', '...sssSs.....gggggg.', '..ssssss.......gg...', '..ss.sss.......gg...', '.....ss.............'],
  salvo: ['rr.........rr.......', 'rroo.......rroo.....', '..oobb.......oobb...', '...bbSs.......bbSs..', '...bSSss......bSSss.', '.....ssss.......ssss', '......sdd........sdd', '.......dd.........dd', '......rr............', '......rroo..........', '........oobb........', '.........bbSs.......', '.........bSSss......', '...........ssss.....', '............sdd.....', '.............dd.....'],
};

// ------------------------------------------------------------------ people

const BODY: Record<'S' | 'N' | 'E', string[]> = {
  S: ['.hhh.', '.HHH.', '.fff.', 'ttttt', 'TGtTT', '.TGT.'],
  N: ['.hhh.', '.hhh.', '.HHH.', 'ttttt', 'TpppT', '.ppp.'],
  E: ['.hhh..', '.HHHH.', '..ff..', '.ttt..', '.TtGGGG', '.TT...'],
};
const LEGS: Record<'S' | 'E', string[][]> = {
  S: [
    ['.b.b.', '.b.b.'],
    ['.b.b.', '.b...'],
    ['.b.b.', '...b.'],
  ],
  E: [
    ['.b.b.', '.b.b.'],
    ['.bb..', 'b..b.'],
    ['.bb..', '.bb..'],
  ],
};

export type Squad = 'rifles' | 'harpoons' | 'sappers';

/** Columns: east, south, west, north. Rows: stand, step, step, fallen. */
function people(team: Side, squad: Squad): Strip {
  const gunner = squad === 'harpoons';
  const r = RAMP[team === 0 ? 'player' : 'enemy'];
  const ink: Record<string, string> = {
    h: r[4],
    H: r[3],
    f: '#e3ad84',
    t: r[2],
    T: r[1],
    b: '#5f6a80',
    p: '#6a4836',
    G: '#aeb5b1',
    g: '#7d8488',
    W: '#8a5f40',
  };
  const w = 15;
  const h = 14;
  const c = sheet(w * 4, h * 4);
  const plot = (buf: Uint32Array, rows: string[], ox: number, oy: number, flip: boolean) => {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const k = row[x];
        if (k === '.') continue;
        const px = flip ? w - 1 - (ox + x) : ox + x;
        buf[(oy + y) * w + px] = pack(ink[k]);
      }
    });
  };
  (['E', 'S', 'W', 'N'] as const).forEach((dir, col) => {
    const face = dir === 'W' ? 'E' : dir;
    for (let f = 0; f < 4; f++) {
      const buf = new Uint32Array(w * h);
      if (f === 3) {
        plot(buf, ['.tttbb', 'fTTTbb', 'hh....'], 4, 9, dir === 'W');
      } else {
        const body = [...BODY[face]];
        if (gunner && face === 'E') body[4] = '.TtT..';
        if (gunner && face === 'S') [body[4], body[5]] = ['TttTT', '.TTT.'];
        plot(buf, body, 5, 3, dir === 'W');
        plot(buf, LEGS[face === 'E' ? 'E' : 'S'][f], 5, 9, dir === 'W');
        if (squad === 'sappers') {
          // A spade over the shoulder and a satchel.
          if (face === 'E') plot(buf, ['GG.....', 'GG.....', '.WW....', '...WW..'], 3, 3, dir === 'W');
          else plot(buf, ['G', 'G', 'W', 'W', 'W', 'W', 'W'], face === 'S' ? 4 : 10, 3, false);
          if (face !== 'E') plot(buf, ['pp'], face === 'S' ? 8 : 5, 8, false);
        }
        // Harpoon tube, carried on the shoulder.
        if (gunner && face === 'E') plot(buf, ['WggggGGG', '.g......'], 3, 6, dir === 'W');
        if (gunner && face === 'S') plot(buf, ['W', 'g', 'g', 'g', 'G', 'G'], 5, 4, false);
        if (gunner && face === 'N') plot(buf, ['G', 'G', 'g', 'g', 'g', 'W'], 9, 1, false);
      }
      rim(buf, w, h);
      blit(c, buf, col * w, f * h, w, h);
    }
  });
  return { c, w, h, ax: 7, ay: 11, n: 4 };
}

// ------------------------------------------------------------- effects etc.

function blast(r: number, wet: boolean, seed: number): Strip {
  const n = 11;
  const s = r * 2 + 6;
  const c = sheet(s * n, s);
  const cols = (wet ? [WATER[7], WATER[7], WATER[6], WATER[6], WATER[5], WATER[4], WATER[4]] : FIRE).map(pack);
  for (let f = 0; f < n; f++) {
    const t = f / (n - 1);
    const buf = new Uint32Array(s * s);
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const dx = (x - s / 2 + 0.5) / r;
        const dy = (y - s / 2 + 0.5) / (wet ? r * 0.7 : r) + t * 0.25;
        const d = Math.sqrt(dx * dx + dy * dy);
        const k = noise(x / (r * 0.3) + f * 0.1, y / (r * 0.3) + f * 0.32, seed) * 0.65 + noise(x / 2.2, y / 2.2 + f * 0.4, seed + 1) * 0.35;
        if (d > 0.36 + 0.55 * Math.sqrt(t) + (k - 0.5) * 0.5) continue;
        if (k < t * 1.05 - 0.3) continue;
        const heat = 1.3 - t * 1.5 - d * 0.5 + (k - 0.5) * 0.9;
        buf[y * s + x] = cols[heat > 0.95 ? 0 : heat > 0.76 ? 1 : heat > 0.55 ? 2 : heat > 0.36 ? 3 : heat > 0.18 ? 4 : heat > 0 ? 5 : 6];
      }
    blit(c, buf, f * s, 0, s, s);
  }
  return { c, w: s, h: s, ax: s / 2, ay: s / 2, n };
}

function reedClumps(): Strip {
  const w = 9;
  const h = 12;
  const n = 4;
  const c = sheet(w * n * 2, h);
  const g = c.getContext('2d')!;
  for (let sway = 0; sway < 2; sway++)
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 5; k++) {
        const x = 1 + Math.floor(hash(i, k, 3) * 7);
        const tall = 5 + Math.floor(hash(i, k, 4) * 6);
        g.fillStyle = GROUND.reeds[1 + Math.floor(hash(i, k, 5) * 4)];
        g.fillRect((sway * n + i) * w + x, h - tall, 1, tall);
        const tip = x + (sway ? 1 : 0);
        g.fillRect((sway * n + i) * w + Math.min(w - 1, tip), h - tall - 1, 1, 1);
        if (hash(i, k, 6) > 0.5) {
          g.fillStyle = '#7a5a3a';
          g.fillRect((sway * n + i) * w + Math.min(w - 1, tip), h - tall - 1, 1, 2);
        }
      }
    }
  return { c, w, h, ax: 4, ay: h - 1, n: n * 2 };
}

function flags(): Strip {
  const w = 12;
  const h = 9;
  const c = sheet(w * 4, h * 3);
  const g = c.getContext('2d')!;
  (['player', 'enemy', 'neutral'] as const).forEach((side, r) => {
    for (let f = 0; f < 4; f++)
      for (let x = 0; x < 10; x++) {
        const y = Math.round(Math.sin((x / 9) * 5 - (f / 4) * TAU) * (x / 9) * 1.4) + 1;
        for (let k = 0; k < 6; k++) {
          const shade = Math.cos((x / 9) * 5 - (f / 4) * TAU) > 0 ? 3 : 2;
          g.fillStyle = k === 0 || k === 5 || x === 9 ? INK : side === 'player' && k > 1 && k < 4 && x > 2 && x < 6 ? INK : RAMP[side][shade];
          g.fillRect(f * w + x, r * h + y + k, 1, 1);
        }
      }
  });
  return { c, w, h, ax: 0, ay: 0, n: 4 };
}

// 3x5 lettering for the battlefield itself: scores and soundings.
const GLYPH: Record<string, string> = {
  '0': '75557', '1': '26227', '2': '61247', '3': '61216', '4': '55711', '5': '74616', '6': '34757', '7': '71222', '8': '75757', '9': '75716',
  '+': '02720', '-': '00700', ':': '02020', '.': '00002', '/': '11244', '!': '22202', x: '05250',
};

export function drawText(g: CanvasRenderingContext2D, s: string, x: number, y: number, col: string) {
  const w = s.length * 4 - 1;
  x = Math.round(x - w / 2);
  y = Math.round(y);
  for (const pass of [0, 1]) {
    g.fillStyle = pass ? col : INK;
    for (let i = 0; i < s.length; i++) {
      const code = GLYPH[s[i]];
      if (!code) continue;
      for (let r = 0; r < 5; r++) {
        const bits = +code[r];
        for (let b = 0; b < 3; b++) {
          if (!(bits & (4 >> b))) continue;
          if (pass) g.fillRect(x + i * 4 + b, y + r, 1, 1);
          else g.fillRect(x + i * 4 + b - 1, y + r - 1, 3, 3);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ bundle

export interface Sprites {
  body: Partial<Record<Kind, [Strip, Strip]>>;
  /** Guns turn separately; lift is how high they sit above the ground. */
  gun: Partial<Record<Kind, { s: [Strip, Strip]; lift: number; back: number }>>;
  men: Record<Squad, [Strip, Strip]>;
  mine: Strip;
  plates: { dyke: Strip; mine: Strip };
  hq: [Strip, Strip];
  hqShadow: [Strip, Strip];
  yards: { hq: Strip; works: Strip };
  works: Strip;
  worksShadow: Strip;
  kirk: Strip;
  kirkShadow: Strip;
  wreck: Strip;
  wreckShadow: Strip;
  rocks: Strip[];
  rockShadows: Strip[];
  reeds: Strip;
  flags: Strip;
  boom: Strip[];
  splash: Strip[];
}

let cache: Sprites | null = null;

export function sprites(): Sprites {
  if (cache) return cache;
  const both = (v: Vox | Vox[], w: number, h: number, ay: number): [Strip, Strip] => [strip(v, HEADINGS, w, h, ay, 0), strip(v, HEADINGS, w, h, ay, 1)];
  const one = (v: Vox, side: Side = 2) => {
    const h = Math.ceil(v.ny * K + v.nz * Z) + 4;
    return strip(v, 1, v.nx + 4, h, Math.ceil(v.nz * Z + (v.ny * K) / 2) + 2, side);
  };
  const st = station();
  const ph = pumphouse();
  const wk = works();
  const ki = kirk();
  const wr = wreck();
  const rocks = [boulder(1, 8), boulder(2, 6), boulder(3, 7)];
  cache = {
    body: {
      skimmer: both(skimmerHull(), 26, 26, 16),
      crawler: both(crawlerHull(), 24, 22, 13),
      mortar: both(mortarBody(), 26, 28, 18),
      strider: both([0, 0.25, 0.5, 0.75].map(striderBody), 34, 40, 26),
      gunboat: both(gunboatHull(), 50, 46, 28),
      gunpost: [one(postBase(), 0), one(postBase(), 1)],
      dredger: both(dredgerBody(), 92, 88, 54),
    },
    gun: {
      crawler: { s: both(crawlerGun(), 30, 26, 14), lift: 3, back: 0 },
      skimmer: { s: both(skimmerGun(), 18, 16, 9), lift: 3, back: -4 },
      strider: { s: both(striderGun(), 36, 32, 17), lift: 12, back: 0 },
      gunboat: { s: both(gunboatGun(), 34, 30, 17), lift: 5, back: 9 },
      gunpost: { s: both(postGun(), 32, 28, 15), lift: 3, back: 0 },
      dredger: { s: both(dredgerGun(), 34, 30, 17), lift: 10, back: -6 },
    },
    men: {
      rifles: [people(0, 'rifles'), people(1, 'rifles')],
      harpoons: [people(0, 'harpoons'), people(1, 'harpoons')],
      sappers: [people(0, 'sappers'), people(1, 'sappers')],
    },
    mine: one(mineModel(3), 0),
    plates: { dyke: strip(dykeModel(), 1, 34, 28, 17, 0, 0.42), mine: one(mineModel(6), 0) },
    hq: [one(st, 0), one(ph, 1)],
    hqShadow: [castShadow(st), castShadow(ph)],
    yards: { hq: yard(62, 60, 5), works: yard(44, 44, 8) },
    works: one(wk),
    worksShadow: castShadow(wk),
    kirk: one(ki),
    kirkShadow: castShadow(ki),
    wreck: one(wr),
    wreckShadow: castShadow(wr),
    rocks: rocks.map((r) => one(r)),
    rockShadows: rocks.map(castShadow),
    reeds: reedClumps(),
    flags: flags(),
    boom: [blast(6, false, 3), blast(12, false, 4), blast(20, false, 5), blast(30, false, 6)],
    splash: [blast(5, true, 7), blast(10, true, 8), blast(16, true, 9)],
  };
  return cache;
}

/** Offsets of each man in a squad, front rank first. */
export const RANKS: Record<Squad, [number, number][]> = {
  sappers: [
    [0, -5],
    [-7, 4],
    [6, 6],
  ],
  rifles: [
    [-5, -4],
    [5, -3],
    [-4, 5],
    [6, 6],
  ],
  harpoons: [
    [0, -4],
    [-7, 4],
    [6, 5],
  ],
};

/** Draw a unit standing still, for the sidebar and briefings. */
export function portrait(kind: Kind, side: 0 | 1, w = 34, h = 26, heading = 2): HTMLCanvasElement {
  const S = sprites();
  const c = sheet(w, h);
  const g = c.getContext('2d')!;
  const cx = Math.floor(w / 2);
  let cy = Math.floor(h / 2) + 5;
  if (DEFS[kind].men) {
    const squad = kind as Squad;
    const m = S.men[squad][side];
    cy -= 1;
    for (const [x, y] of [...RANKS[squad]].sort((a, b) => a[1] - b[1])) g.drawImage(m.c, 0, 0, m.w, m.h, cx + x - m.ax, cy + y - m.ay + 2, m.w, m.h);
    return c;
  }
  if (kind === 'strider') cy += 4;
  if (kind === 'hq' || kind === 'works') {
    const s = kind === 'hq' ? S.hq[side] : S.works;
    g.drawImage(s.c, cx - s.ax, h - s.h);
    return c;
  }
  const b = S.body[kind]![side];
  const f = b.n === 1 ? 0 : heading;
  g.drawImage(b.c, f * b.w, 0, b.w, b.h, cx - b.ax, cy - b.ay, b.w, b.h);
  const gun = S.gun[kind];
  if (gun) {
    const s = gun.s[side];
    const a = (heading / HEADINGS) * TAU;
    g.drawImage(s.c, heading * s.w, 0, s.w, s.h, Math.round(cx + Math.cos(a) * gun.back) - s.ax, Math.round(cy + Math.sin(a) * gun.back * K) - gun.lift - s.ay, s.w, s.h);
  }
  return c;
}

export { K as TILT };
