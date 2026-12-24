import { CHART, GROUND, mix32, u32 } from './palette';
import { BAYER, clamp, fbm, hash, noise, smooth } from './util';

export const TILE = 16;

/** Water levels, in the same 0..255 units as the elevation map. */
export const LOW = 64;
export const HIGH = 131;
/** Ground between these two heights is tidal. */
export const SHORE_LOW = 61;
export const SHORE_HIGH = 137;

export const enum Mat {
  Deep,
  Flat,
  Sand,
  Reeds,
  Dyke,
  Rock,
}

/** One map character covers 2x2 tiles. */
const HEIGHT: Record<string, number> = {
  '~': 24,
  ',': 86,
  '-': 114,
  '.': 168,
  '"': 160,
  '=': 216,
  '#': 212,
  K: 172,
  W: 118,
  '1': 80,
  '2': 80,
  '3': 80,
  '4': 80,
};
const MATERIAL: Record<string, Mat> = {
  '~': Mat.Deep,
  ',': Mat.Flat,
  '-': Mat.Flat,
  '.': Mat.Sand,
  '"': Mat.Reeds,
  '=': Mat.Dyke,
  '#': Mat.Rock,
  W: Mat.Flat,
  '1': Mat.Flat,
  '2': Mat.Flat,
  '3': Mat.Flat,
  '4': Mat.Flat,
};

export interface Mark {
  c: string;
  tx: number;
  ty: number;
}

export interface Sample {
  h: number;
  m: Mat;
}

const MUD = GROUND.mud.map((c) => u32(c));
const SAND = GROUND.sand.map((c) => u32(c));
const REEDS = GROUND.reeds.map((c) => u32(c));
const DYKE = GROUND.dyke.map((c) => u32(c));
const ROAD = GROUND.road.map((c) => u32(c));
const ROCK = GROUND.rock.map((c) => u32(c));
const WET = u32('#3b4a58');

/** Turn a character map into a height function with organic edges. */
export function field(rows: string[], seed: number) {
  const cw = Math.max(...rows.map((r) => r.length));
  const ch = rows.length;
  const hs = new Float32Array(cw * ch);
  const ms = new Uint8Array(cw * ch);
  const pads: { x: number; y: number; r: number }[] = [];
  const marks: Mark[] = [];
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const c = rows[y][x] ?? '~';
      hs[y * cw + x] = HEIGHT[c] ?? 168;
      ms[y * cw + x] = MATERIAL[c] ?? Mat.Sand;
      if ('~,-."=#'.includes(c)) continue;
      marks.push({ c, tx: x * 2, ty: y * 2 });
      if ('HESGgKX'.includes(c)) {
        const size = c === 'H' || c === 'E' ? 3 : c === 'G' || c === 'g' ? 1 : 2;
        pads.push({ x: x * 32 + size * 8, y: y * 32 + size * 8, r: size * 8 + 14 });
      }
    }
  }
  const at = (px: number, py: number, out: Sample) => {
    const wx = (fbm(px / 40, py / 40, seed) - 0.5) * 1.05;
    const wy = (fbm(px / 40, py / 40, seed + 3) - 0.5) * 1.05;
    const u = clamp(px / 32 - 0.5 + wx, 0, cw - 1.001);
    const v = clamp(py / 32 - 0.5 + wy, 0, ch - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fx = smooth(u - i);
    const fy = smooth(v - j);
    const k = j * cw + i;
    const a = hs[k] + (hs[k + 1] - hs[k]) * fx;
    const b = hs[k + cw] + (hs[k + cw + 1] - hs[k + cw]) * fx;
    let h = a + (b - a) * fy;
    const m = ms[(j + (v - j > 0.5 ? 1 : 0)) * cw + i + (u - i > 0.5 ? 1 : 0)] as Mat;
    const rough = m === Mat.Rock ? 46 : m === Mat.Dyke ? 8 : 24;
    h += (fbm(px / 15, py / 15, seed + 9) - 0.5) * rough;
    if (h > 58 && h < 146 && m !== Mat.Dyke) {
      // Creeks: thin winding hollows that fill before the open mud does.
      const bend = (noise(px / 23, py / 23, seed + 24) - 0.5) * 0.9;
      const ridge = 1 - Math.abs(noise(px / 50 + bend, py / 64 - bend, seed + 21) * 2 - 1);
      if (ridge > 0.9) h -= (ridge - 0.9) * 260;
    }
    for (const p of pads) {
      const dx = px - p.x;
      const dy = py - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < p.r + 14 && h < 172) h += (172 - h) * clamp((p.r + 14 - d) / 14, 0, 1);
    }
    out.h = h;
    out.m = m;
  };
  return { cw, ch, marks, at };
}

const band = (h: number) => (h < 36 ? 0 : h < SHORE_LOW ? 1 : h < SHORE_HIGH ? 2 : h < 192 ? 3 : 4);
const BANDS = [CHART.deep, CHART.shoal, CHART.dry, CHART.land, CHART.high].map((c) => u32(c));
const LINE = u32(CHART.line);

/** A small sea chart of a mission map, for the briefing. */
export function sketch(rows: string[], seed: number, w: number) {
  const f = field(rows, seed);
  const step = (f.cw * 32) / w;
  const h = Math.round((f.ch * 32) / step);
  const img = new ImageData(w, h);
  const buf = new Uint32Array(img.data.buffer);
  const bs = new Uint8Array(w * h);
  const s: Sample = { h: 0, m: Mat.Flat };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      f.at(x * step, y * step, s);
      bs[y * w + x] = band(s.h) + (s.m === Mat.Rock && s.h > SHORE_HIGH ? 8 : 0);
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const edge = (x < w - 1 && bs[i + 1] !== bs[i]) || (y < h - 1 && bs[i + w] !== bs[i]);
      buf[i] = edge || (bs[i] & 8 && (x + y) & 1) ? LINE : BANDS[bs[i] & 7];
    }
  return { img, w, h, marks: f.marks.map((m) => ({ c: m.c, x: (m.tx * TILE + 16) / step, y: (m.ty * TILE + 16) / step })) };
}

/**
 * The battlefield as a per-pixel height map. The tide is just a height, so the
 * waterline creeps over the mud wherever the ground happens to be low.
 */
export class Terrain {
  readonly w: number;
  readonly h: number;
  readonly pw: number;
  readonly ph: number;
  readonly elev: Uint8Array;
  readonly mat: Uint8Array;
  ground!: Uint32Array;
  wet!: Uint32Array;
  chart!: Uint32Array;
  /** Per-tile material and mean height. */
  readonly tile: Uint8Array;
  readonly tileH: Uint8Array;
  marks: Mark[] = [];
  private seed = 0;
  private roadLift = 0;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.pw = w * TILE;
    this.ph = h * TILE;
    this.elev = new Uint8Array(this.pw * this.ph);
    this.mat = new Uint8Array(this.pw * this.ph);
    this.tile = new Uint8Array(w * h);
    this.tileH = new Uint8Array(w * h);
  }

  static fromMap(rows: string[], seed: number) {
    const f = field(rows, seed);
    const t = new Terrain(f.cw * 2, f.ch * 2);
    t.marks = f.marks;
    t.fill(f.at);
    t.paint(seed);
    return t;
  }

  /** Evaluate a height function over every pixel, then summarise per tile. */
  fill(fn: (px: number, py: number, out: Sample) => void) {
    const s: Sample = { h: 0, m: Mat.Flat };
    const { pw, ph, w } = this;
    const sum = new Float32Array(this.tile.length);
    const votes = new Uint16Array(this.tile.length * 6);
    for (let y = 0, i = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++, i++) {
        fn(x, y, s);
        const h = clamp(s.h, 0, 255) | 0;
        let m = s.m;
        if (h < SHORE_LOW) m = Mat.Deep;
        else if (h < SHORE_HIGH) m = Mat.Flat;
        else if (m === Mat.Deep || m === Mat.Flat) m = Mat.Sand;
        this.elev[i] = h;
        this.mat[i] = m;
        const ti = (y >> 4) * w + (x >> 4);
        sum[ti] += h;
        votes[ti * 6 + m]++;
      }
    }
    for (let i = 0; i < this.tile.length; i++) {
      this.tileH[i] = sum[i] / 256;
      let best = 0;
      for (let m = 1; m < 6; m++) if (votes[i * 6 + m] > votes[i * 6 + best]) best = m;
      this.tile[i] = best;
    }
  }

  /** Colour the ground and draw the matching sea chart. */
  paint(seed: number, roadLift = 0) {
    const n = this.pw * this.ph;
    this.seed = seed;
    this.roadLift = roadLift;
    this.ground = new Uint32Array(n);
    this.wet = new Uint32Array(n);
    this.chart = new Uint32Array(n);
    this.paintRect(0, 0, this.pw, this.ph);
  }

  private paintRect(x0: number, y0: number, x1: number, y1: number) {
    const { pw, ph, elev, mat, ground, wet, chart, seed, roadLift } = this;
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(pw, x1);
    y1 = Math.min(ph, y1);
    for (let y = y0; y < y1; y++) {
      const up = y > 0 ? -pw : 0;
      const dn = y < ph - 1 ? pw : 0;
      for (let x = x0, i = y * pw + x0; x < x1; x++, i++) {
        const h = elev[i];
        const lf = x > 0 ? -1 : 0;
        const rt = x < pw - 1 ? 1 : 0;
        // Light comes from the north-west.
        const lit = clamp((elev[i + rt + dn] - elev[i + lf + up]) * 0.062, -1.7, 1.7);
        const by = (BAYER[((y & 3) << 2) | (x & 3)] / 16 - 0.47) * 0.75;
        const grain = noise(x / 9, y / 9, seed + 31) - 0.5;
        let s: number;
        let ramp: number[];
        switch (mat[i] as Mat) {
          case Mat.Deep:
          case Mat.Flat: {
            ramp = MUD;
            const rip = Math.sin((x * 0.5 + y * 0.95) * 0.52 + noise(x / 30, y / 30, seed + 41) * 13);
            s = 0.9 + ((h - SHORE_LOW) / (SHORE_HIGH - SHORE_LOW)) * 3.3 + lit * 1.1 + grain * 0.7;
            if (rip > 0.62) s += 0.62;
            else if (rip < -0.8) s -= 0.4;
            if (h > 127 && noise(x / 5, y / 4, seed + 51) > 0.74) {
              ramp = REEDS;
              s = 0.6 + grain;
            }
            break;
          }
          case Mat.Sand:
            ramp = SAND;
            s = 2.6 + grain * 2.1 + lit * 1.2 + (h < 148 ? -0.8 : 0);
            break;
          case Mat.Reeds: {
            ramp = REEDS;
            s = 1.9 + grain * 2 + lit;
            const c = hash(x >> 2, y >> 2, seed + 61);
            if (((c * 16) & 3) === (x & 3) && (y & 3) < 3) s += c > 0.5 ? 1.5 : 0.8;
            break;
          }
          case Mat.Dyke:
            if (h > 194) {
              ramp = ROAD;
              s = 2.7 + roadLift + grain * 1.6 + lit * 0.7;
            } else {
              ramp = DYKE;
              s = 2.3 + grain * 1.2 + lit * 1.5;
            }
            break;
          default:
            ramp = ROCK;
            s = 1.9 + (noise(x / 6, y / 5, seed + 71) - 0.5) * 3.2 + lit * 1.5;
        }
        let c = ramp[clamp(Math.floor(s + 0.5 + by), 0, 5)];
        const speck = hash(x, y, seed + 81);
        if (speck < 0.0035 && h > 74 && h < 190) c = mat[i] === Mat.Flat ? SAND[4] : ROAD[1];
        ground[i] = c;
        wet[i] = mix32(c, WET);

        const b = band(h);
        chart[i] =
          band(elev[i + rt]) !== b || band(elev[i + dn]) !== b
            ? LINE
            : mat[i] === Mat.Rock && ((x + y) & 3) === 0
              ? LINE
              : mat[i] === Mat.Reeds && (x & 7) === 3 && (y & 7) < 3
                ? LINE
                : BANDS[b];
      }
    }
  }

  /**
   * Bank up a 2x2-tile block of mud into a dry road. `f` is how much of the
   * remaining height to add, so repeated calls make the ground rise.
   */
  raise(tx: number, ty: number, f: number) {
    const { pw, ph, w, h, elev, mat } = this;
    const cx = (tx + 1) * TILE;
    const cy = (ty + 1) * TILE;
    const R = TILE + 9;
    for (let y = Math.max(1, cy - R); y < Math.min(ph - 1, cy + R); y++)
      for (let x = Math.max(1, cx - R); x < Math.min(pw - 1, cx + R); x++) {
        const dx = Math.max(0, Math.abs(x + 0.5 - cx) - TILE + 1);
        const dy = Math.max(0, Math.abs(y + 0.5 - cy) - TILE + 1);
        const d = Math.sqrt(dx * dx + dy * dy) + (noise(x / 5, y / 5, this.seed + 90) - 0.5) * 5;
        const k = smooth(clamp(1.35 - d / 7, 0, 1)) * f;
        const i = y * pw + x;
        if (k <= 0 || elev[i] >= 206) continue;
        elev[i] = Math.round(elev[i] + (206 - elev[i]) * k);
        if (elev[i] >= SHORE_HIGH && mat[i] <= Mat.Flat) mat[i] = Mat.Dyke;
        else if (elev[i] >= SHORE_LOW && mat[i] === Mat.Deep) mat[i] = Mat.Flat;
      }
    const votes = new Uint16Array(6);
    for (let ny = Math.max(0, ty - 1); ny < Math.min(h, ty + 3); ny++)
      for (let nx = Math.max(0, tx - 1); nx < Math.min(w, tx + 3); nx++) {
        let sum = 0;
        votes.fill(0);
        for (let y = ny * TILE; y < ny * TILE + TILE; y++)
          for (let x = nx * TILE; x < nx * TILE + TILE; x++) {
            sum += elev[y * pw + x];
            votes[mat[y * pw + x]]++;
          }
        this.tileH[ny * w + nx] = sum / 256;
        this.tile[ny * w + nx] = votes.indexOf(Math.max(...votes));
      }
    if (this.ground) this.paintRect(cx - R - 2, cy - R - 2, cx + R + 2, cy + R + 2);
  }

  /** Burn a crater into the ground so battles leave marks. */
  scorch(cx: number, cy: number, r: number) {
    const { pw, ph } = this;
    if (!this.ground) return;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(pw - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r * 0.8));
    const y1 = Math.min(ph - 1, Math.ceil(cy + r * 0.8));
    const dark = u32('#241d24');
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.sqrt((x - cx) ** 2 + ((y - cy) / 0.8) ** 2) / r;
        if (d + hash(x, y, 5) * 0.5 > 1.05) continue;
        const i = y * pw + x;
        this.ground[i] = d < 0.4 ? mix32(mix32(this.ground[i], dark), dark) : mix32(this.ground[i], dark);
        this.wet[i] = mix32(this.wet[i], dark);
      }
    }
  }
}
