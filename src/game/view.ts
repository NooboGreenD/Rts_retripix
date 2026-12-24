import { DEFS, TOOLS, type Tool } from './defs';
import { FIRE, INK, RAMP, WATER, mix32, u32 } from './palette';
import type { Ent, Ev, Sim } from './sim';
import { HEADINGS, RANKS, TILT, burnt, drawText, headingFrame, sheet, sprites, type Sprites, type Squad, type Strip } from './sprites';
import { HIGH, LOW, Mat, TILE, type Terrain } from './terrain';
import { BAYER, clamp, hash, lerp, noise } from './util';

export interface Marker {
  x: number;
  y: number;
  t: number;
  hostile: boolean;
}

/** Everything the player's hands are doing, drawn over the field. */
export interface Overlay {
  sel: Set<number>;
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Keyboard crosshair in map pixels. */
  cross: { x: number; y: number } | null;
  /** A tool being aimed, and whether it would work here. */
  site: { tool: Tool; x: number; y: number; ok: boolean } | null;
  hover: number;
  aiming: boolean;
}

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  life: number;
  col: string;
  size: number;
  heavy: boolean;
  plus?: boolean;
}
interface Puff {
  s: Strip;
  x: number;
  y: number;
  t: number;
  fps: number;
}
interface Trace {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
}
interface Fallen {
  s: Strip;
  sx: number;
  sy: number;
  x: number;
  y: number;
  t: number;
  dark: boolean;
}

// Gull wings, body outwards: heights for each pixel of span.
const RISE = [0, 0, -1, -2, -2];
const GLIDE = [0, -1, -1, 0, 1];
const FALL = [0, 0, 0, 1, 2];

const WATERS = WATER.map((c) => u32(c));
const SEA_FLOOR = 24;
const DIM = u32('#1a1a2e', 118);
const GLINT = new Uint8Array(128 * 128);
for (let y = 0; y < 128; y++)
  for (let x = 0; x < 128; x++) {
    // Blend across the edges so the texture tiles.
    const f = (a: number, b: number) => noise(a / 7, b / 3.2, 200) * 0.7 + noise(a / 3, b / 2, 201) * 0.3;
    const u = x / 128;
    const v = y / 128;
    const k = lerp(lerp(f(x, y), f(x - 128, y), u), lerp(f(x, y - 128), f(x - 128, y - 128), u), v);
    GLINT[y * 128 + x] = clamp((k - 0.5) * 1.7 + 0.5, 0, 1) * 255;
  }

/** A pool of light, dithered towards its edge. */
const GLOW = 60;
let pool: HTMLCanvasElement | null = null;
function glow() {
  if (pool) return pool;
  const h = Math.round(GLOW * TILT * 2);
  pool = sheet(GLOW * 2, h);
  const g = pool.getContext('2d')!;
  g.fillStyle = 'rgba(255,224,122,.34)';
  for (let y = 0; y < h; y++)
    for (let x = 0; x < GLOW * 2; x++) {
      const d = Math.hypot((x - GLOW) / GLOW, (y - h / 2) / (h / 2));
      if ((1 - d) * 1.15 > (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16) g.fillRect(x, y, 1, 1);
    }
  return pool;
}

export class View {
  readonly canvas: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  /** Size in game pixels. */
  w = 1;
  h = 1;
  shake = 0;
  calm = false;
  markers: Marker[] = [];
  private S: Sprites;
  private img!: ImageData;
  private buf!: Uint32Array;
  private fogC = sheet(1, 1);
  private fogImg!: ImageData;
  private fogBuf!: Uint32Array;
  private wetLine = LOW;
  private clock = 0;
  private blink = 0;
  private bits: Bit[] = [];
  private puffs: Puff[] = [];
  private traces: Trace[] = [];
  private fallen: Fallen[] = [];
  private texts: { s: string; x: number; y: number; t: number }[] = [];
  private flashes = new Map<number, number>();
  private visF: Float32Array | null = null;
  private expF: Float32Array | null = null;
  private shroud: Uint32Array | null = null;
  private scenery: { kind: 'rock' | 'reed'; x: number; y: number; f: number }[][] = [];
  private gulls: { x: number; y: number; a: number; r: number; v: number; h: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.S = sprites();
  }

  resize(w: number, h: number) {
    w = Math.max(32, Math.floor(w));
    h = Math.max(32, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = this.canvas.width = w;
    this.h = this.canvas.height = h;
    this.img = new ImageData(w, h);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.fogC = sheet(w, h);
    this.fogImg = new ImageData(w, h);
    this.fogBuf = new Uint32Array(this.fogImg.data.buffer);
  }

  /** Prepare scenery and the unexplored chart for a new battlefield. */
  open(t: Terrain) {
    const n = t.w * t.h;
    this.visF = new Float32Array(n);
    this.expF = new Float32Array(n);
    const ink = u32('#2f4250');
    this.shroud = new Uint32Array(t.chart.length);
    for (let i = 0; i < t.chart.length; i++) this.shroud[i] = mix32(t.chart[i], ink);
    this.scenery = Array.from({ length: t.h }, () => []);
    for (let y = 0; y < t.h; y++)
      for (let x = 0; x < t.w; x++) {
        const m = t.tile[y * t.w + x];
        if (m === Mat.Rock && hash(x, y, 1) < 0.62) {
          this.scenery[y].push({ kind: 'rock', x: x * TILE + 4 + hash(x, y, 2) * 8, y: y * TILE + 6 + hash(x, y, 3) * 7, f: Math.floor(hash(x, y, 4) * 3) });
        } else if (m === Mat.Reeds) {
          for (let k = 0; k < 4; k++) {
            this.scenery[y].push({ kind: 'reed', x: x * TILE + ((k & 1) * 8 + hash(x, y, 10 + k) * 8), y: y * TILE + 3 + (k >> 1) * 8 + hash(x, y, 20 + k) * 6, f: Math.floor(hash(x, y, 30 + k) * 4) });
          }
        }
      }
    for (const row of this.scenery) row.sort((a, b) => a.y - b.y);
    this.wetLine = HIGH - 20;
    this.bits = [];
    this.puffs = [];
    this.traces = [];
    this.fallen = [];
    this.texts = [];
    this.markers = [];
    this.gulls = Array.from({ length: 7 }, (_, i) => ({ x: hash(i, 1, 9) * t.pw, y: hash(i, 2, 9) * t.ph, a: hash(i, 3, 9) * 6.28, r: 0.25 + hash(i, 4, 9) * 0.4, v: 26 + hash(i, 5, 9) * 14, h: 22 + hash(i, 6, 9) * 14 }));
  }

  // --------------------------------------------------------------- ground

  /** The sea and the seabed, one pixel at a time. */
  paintGround(t: Terrain, level: number, cx: number, cy: number) {
    const { w, h, buf } = this;
    const { pw, ph, elev, ground, wet } = t;
    const lvl = Math.round(level * 16);
    const wl = Math.round(this.wetLine * 16);
    const k = this.calm ? 0 : this.clock;
    const a1 = Math.floor(k * 6);
    const a2 = Math.floor(k * 3.4);
    const b1 = Math.floor(k * 4.3);
    const b2 = Math.floor(k * 7.7);
    const pulse = Math.floor(k * 80);
    const x0 = Math.max(0, -cx);
    const x1 = Math.min(w, pw - cx);
    for (let y = 0, o = 0; y < h; y++) {
      const wy = cy + y;
      const inside = wy >= 0 && wy < ph;
      const row = wy * pw + cx;
      const g1 = (((wy + a1) & 127) << 7) | 0;
      const g2 = (((wy - b1) & 127) << 7) | 0;
      const by = (wy & 3) << 2;
      for (let x = 0; x < w; x++, o++) {
        const wx = cx + x;
        const i = row + x;
        const on = inside && x >= x0 && x < x1;
        const e = on ? elev[i] : SEA_FLOOR;
        const dith = BAYER[by | (wx & 3)];
        const e16 = (e << 4) + dith;
        if (e16 >= lvl) {
          buf[o] = e16 < wl ? wet[i] : ground[i];
          continue;
        }
        const glint = GLINT[g1 | ((wx + a2) & 127)] + GLINT[g2 | ((wx - b2) & 127)];
        const d = (lvl - e16) >> 4;
        if (d < 9 && on) {
          // Foam only where dry ground is within reach of this pixel.
          const near = elev[i - 1] << 4 >= lvl || elev[i + 1] << 4 >= lvl || elev[i - pw] << 4 >= lvl || elev[i + pw] << 4 >= lvl;
          const f = (glint + pulse) & 255;
          if (near ? f < 215 : f < 95 && (elev[i - 2] << 4 >= lvl || elev[i + 2] << 4 >= lvl || elev[i - pw * 2] << 4 >= lvl || elev[i + pw * 2] << 4 >= lvl)) {
            buf[o] = near && f < 120 ? WATERS[7] : WATERS[6];
            continue;
          }
        }
        let band = d + (dith >> 1) - 4 < 0 ? 6 : 0;
        if (!band) {
          const q = d + dith * 0.9 - 7;
          band = q < 9 ? 5 : q < 22 ? 4 : q < 40 ? 3 : q < 62 ? 2 : q < 86 ? 1 : 0;
          if (glint > 372) band++;
          else if (glint < 118 && band > 0) band--;
          if (glint > 455 && band < 6) band++;
        }
        buf[o] = d < 15 && on ? mix32(wet[i], WATERS[band]) : WATERS[band];
      }
    }
    this.g.putImageData(this.img, 0, 0);
  }

  tickWater(level: number, dt: number) {
    this.clock += dt;
    this.wetLine = Math.max(level, this.wetLine - dt * 2);
  }

  // ------------------------------------------------------------------- fog

  private paintFog(t: Terrain, cx: number, cy: number) {
    const { w, h, fogBuf } = this;
    const vis = this.visF!;
    const exp = this.expF!;
    const shroud = this.shroud!;
    const deep = shroud[0];
    const gx0 = Math.floor((cx - 8) / TILE);
    const gx1 = Math.floor((cx + w - 8) / TILE);
    const gy0 = Math.floor((cy - 8) / TILE);
    const gy1 = Math.floor((cy + h - 8) / TILE);
    const at = (a: Float32Array, x: number, y: number) => a[clamp(y, 0, t.h - 1) * t.w + clamp(x, 0, t.w - 1)];
    for (let gy = gy0; gy <= gy1; gy++) {
      const py = gy * TILE + 8;
      const sy0 = Math.max(0, py - cy);
      const sy1 = Math.min(h, py - cy + TILE);
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = gx * TILE + 8;
        const sx0 = Math.max(0, px - cx);
        const sx1 = Math.min(w, px - cx + TILE);
        const v0 = at(vis, gx, gy);
        const v1 = at(vis, gx + 1, gy);
        const v2 = at(vis, gx, gy + 1);
        const v3 = at(vis, gx + 1, gy + 1);
        const e0 = at(exp, gx, gy);
        const e1 = at(exp, gx + 1, gy);
        const e2 = at(exp, gx, gy + 1);
        const e3 = at(exp, gx + 1, gy + 1);
        const clear = v0 > 0.99 && v1 > 0.99 && v2 > 0.99 && v3 > 0.99;
        const known = e0 > 0.99 && e1 > 0.99 && e2 > 0.99 && e3 > 0.99;
        const dark = known && v0 < 0.01 && v1 < 0.01 && v2 < 0.01 && v3 < 0.01;
        const blank = e0 + e1 + e2 + e3 < 0.01;
        for (let y = sy0; y < sy1; y++) {
          const o = y * w;
          if (clear) {
            fogBuf.fill(0, o + sx0, o + sx1);
            continue;
          }
          if (dark) {
            fogBuf.fill(DIM, o + sx0, o + sx1);
            continue;
          }
          const wy = cy + y;
          const row = wy >= 0 && wy < t.ph ? wy * t.pw : -1;
          const fy = (wy - py) / TILE;
          for (let x = sx0; x < sx1; x++) {
            const wx = cx + x;
            const chart = row >= 0 && wx >= 0 && wx < t.pw ? shroud[row + wx] : deep;
            if (blank) {
              fogBuf[o + x] = chart;
              continue;
            }
            const fx = (wx - px) / TILE;
            const th = (BAYER[((wy & 3) << 2) | (wx & 3)] + 0.5) / 16;
            const e = (e0 + (e1 - e0) * fx) * (1 - fy) + (e2 + (e3 - e2) * fx) * fy;
            if (e < th) {
              fogBuf[o + x] = chart;
              continue;
            }
            const v = (v0 + (v1 - v0) * fx) * (1 - fy) + (v2 + (v3 - v2) * fx) * fy;
            fogBuf[o + x] = v < th ? DIM : 0;
          }
        }
      }
    }
    this.fogC.getContext('2d')!.putImageData(this.fogImg, 0, 0);
    this.g.drawImage(this.fogC, 0, 0);
  }

  // --------------------------------------------------------------- effects

  consume(evs: Ev[], sim: Sim) {
    const seen = (x: number, y: number) => sim.vis[sim.nav.tileAt(x, y)] === 1;
    for (const e of evs) {
      switch (e.t) {
        case 'shot': {
          if (!seen(e.x, e.y) && !seen(e.tx, e.ty)) break;
          this.flashes.set(e.id, 0.09);
          if (e.shot === 'bullet') {
            for (let i = 0; i < (e.kind === 'rifles' ? 3 : 1); i++) {
              const j = () => (Math.random() - 0.5) * 9;
              this.traces.push({ x0: e.x + Math.cos(e.ang) * 7 + j() * 0.6, y0: e.y - 5 + Math.sin(e.ang) * 5 + j() * 0.6, x1: e.tx + j(), y1: e.ty - 3 + j(), t: -i * 0.05 });
            }
          } else if (e.shot !== 'harpoon') this.smoke(e.x + Math.cos(e.ang) * 13, e.y - 6 + Math.sin(e.ang) * 10, 3);
          break;
        }
        case 'hit':
          if (!seen(e.x, e.y)) break;
          if (e.shot === 'harpoon') this.spark(e.x, e.y - 4, 5);
          else if (e.water) this.puffs.push({ s: this.S.splash[e.shot === 'mortar' ? 2 : 1], x: e.x, y: e.y - 4, t: 0, fps: 20 });
          else {
            this.puffs.push({ s: this.S.boom[e.shot === 'mortar' ? 2 : 0], x: e.x, y: e.y - 3, t: 0, fps: 24 });
            if (e.shot === 'mortar') {
              sim.terrain.scorch(e.x, e.y, 9);
              this.dirt(e.x, e.y, 8);
              this.shake = Math.max(this.shake, 1.5);
            }
          }
          break;
        case 'die':
          this.die(e, sim, seen(e.x, e.y));
          break;
        case 'heal':
          if (!seen(e.x, e.y)) break;
          for (let i = 0; i < (e.big ? 4 : 2); i++) this.bits.push({ x: e.x + (Math.random() - 0.5) * 20, y: e.y + (Math.random() - 0.5) * 10, z: 3, vx: 0, vy: 0, vz: 10 + Math.random() * 14, t: -Math.random() * (e.big ? 0.4 : 0.1), life: 0.8, col: e.big ? '#a9d86a' : FIRE[1], size: e.big ? 3 : 1, heavy: false, plus: e.big });
          break;
        case 'cast':
          if (e.power === 'flare') for (let i = 0; i < 14; i++) this.bits.push({ x: e.x + (Math.random() - 0.5) * 5, y: e.y, z: i * 6, vx: 0, vy: 0, vz: 30, t: -i * 0.03, life: 0.7, col: '#cfc7b4', size: 2, heavy: false });
          break;
        case 'built':
          if (e.tool === 'dyke') this.dirt(e.x, e.y, 6);
          break;
        case 'score':
          this.texts.push({ s: `+${e.n}`, x: e.x, y: e.y - 14, t: 0 });
          break;
      }
    }
  }

  private die(e: Extract<Ev, { t: 'die' }>, sim: Sim, seen: boolean) {
    const S = this.S;
    if (DEFS[e.kind].men) {
      const squad = e.kind as Squad;
      if (!e.water && seen)
        for (const [x, y] of RANKS[squad].slice(0, 2))
          this.fallen.push({ s: S.men[squad][e.side === 0 ? 0 : 1], sx: Math.random() < 0.5 ? 0 : 2, sy: 3, x: e.x + x, y: e.y + y, t: 14, dark: false });
      else if (seen) this.puffs.push({ s: S.splash[0], x: e.x, y: e.y - 3, t: 0, fps: 18 });
      return;
    }
    const big = e.kind === 'hq' || e.kind === 'dredger';
    if (!e.water) sim.terrain.scorch(e.x, e.y, big ? 30 : 11);
    if (!seen && !big) return;
    this.puffs.push({ s: S.boom[big ? 3 : 2], x: e.x, y: e.y - 5, t: 0, fps: big ? 13 : 18 });
    if (big) for (let i = 0; i < 12; i++) this.puffs.push({ s: S.boom[1 + (i % 3)], x: e.x + (Math.random() - 0.5) * 54, y: e.y + (Math.random() - 0.5) * 46, t: -i * 0.13, fps: 15 });
    if (e.water) this.puffs.push({ s: S.splash[2], x: e.x, y: e.y - 4, t: -0.12, fps: 14 });
    else this.dirt(e.x, e.y, big ? 40 : 12);
    this.shake = Math.max(this.shake, big ? 7 : 2.5);
    const body = S.body[e.kind];
    if (body && !e.water && e.kind !== 'gunpost') {
      const s = body[e.side === 0 ? 0 : 1];
      this.fallen.push({ s, sx: headingFrame(e.hd), sy: 0, x: e.x, y: e.y, t: big ? 200 : 26, dark: true });
    }
  }

  private spark(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) this.bits.push({ x, y, z: 3, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 40, vz: Math.random() * 40, t: 0, life: 0.3, col: FIRE[1], size: 1, heavy: true });
  }
  private dirt(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++)
      this.bits.push({ x, y, z: 2, vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 60, vz: 40 + Math.random() * 70, t: 0, life: 0.5 + Math.random() * 0.5, col: ['#4a3f44', '#2a2229', '#72605b', FIRE[2]][i & 3], size: 1 + (i & 1), heavy: true });
  }
  smoke(x: number, y: number, n: number, col = '#8b8790') {
    if (this.bits.length > 420) return;
    for (let i = 0; i < n; i++)
      this.bits.push({ x: x + (Math.random() - 0.5) * 4, y: y + (Math.random() - 0.5) * 3, z: 0, vx: 5 + Math.random() * 6, vy: -1, vz: 9 + Math.random() * 8, t: 0, life: 0.5 + Math.random() * 0.8, col, size: 2, heavy: false });
  }

  // ----------------------------------------------------------------- scene

  /** `ui` keeps marks and aiming alive while the battle itself is frozen. */
  draw(sim: Sim, camX: number, camY: number, a: number, dt: number, o: Overlay, ui = dt) {
    this.blink += ui;
    const { g, S, w, h } = this;
    const t = sim.terrain;
    this.tickWater(sim.level, dt);
    this.shake = Math.max(0, this.shake - dt * 14);
    let cx = Math.round(camX);
    let cy = Math.round(camY);
    if (this.shake > 0.3 && !this.calm) {
      cx += Math.round((Math.random() - 0.5) * this.shake * 1.6);
      cy += Math.round((Math.random() - 0.5) * this.shake * 1.6);
    }
    this.paintGround(t, sim.level, cx, cy);
    const rate = Math.min(1, dt * 7);
    for (let i = 0; i < sim.vis.length; i++) {
      const v = sim.vis[i];
      const e = sim.explored[i];
      const dv = v - this.visF![i];
      const de = e - this.expF![i];
      this.visF![i] = Math.abs(dv) < 0.02 ? v : this.visF![i] + dv * rate;
      this.expF![i] = Math.abs(de) < 0.02 ? e : this.expF![i] + de * rate;
    }
    const on = (x: number, y: number, m = 40) => x > cx - m && y > cy - m && x < cx + w + m && y < cy + h + m;
    const put = (s: Strip, fx: number, fy: number, x: number, y: number, cut = 0) =>
      g.drawImage(s.c, fx * s.w, fy * s.h, s.w, s.h - cut, Math.round(x) - s.ax - cx, Math.round(y) - s.ay - cy, s.w, s.h - cut);

    // Things lying flat.
    for (const f of this.fallen) {
      f.t -= dt;
      if (!on(f.x, f.y)) continue;
      if (f.t < 4) g.globalAlpha = Math.max(0, f.t / 4);
      const sunk = sim.waterAt(f.x, f.y);
      if (f.dark) {
        put(burnt(f.s), f.sx, f.sy, f.x, f.y + (sunk ? 4 : 0), sunk ? 7 : 0);
        if (sunk) this.ripple(f.x, f.y + 3, 8, cx, cy);
        else if (f.t > 6 && Math.random() < dt * 3) this.smoke(f.x, f.y - 6, 1, '#3a3540');
      } else if (!sunk) put(f.s, f.sx, f.sy, f.x, f.y);
      g.globalAlpha = 1;
    }
    if (this.fallen.some((f) => f.t <= 0)) this.fallen = this.fallen.filter((f) => f.t > 0);

    for (const m of sim.mines) {
      if (m.side !== 0 || !on(m.x, m.y)) continue;
      put(S.mine, 0, 0, m.x, m.y + 1);
      if (m.t <= 0 && Math.floor(this.clock * 1.6 + m.x) % 3 === 0) {
        g.fillStyle = FIRE[1];
        g.fillRect(Math.round(m.x) - cx, Math.round(m.y) - 8 - cy, 1, 1);
      }
    }

    // Everything standing, back to front.
    const list: { y: number; f: () => void }[] = [];
    const y0 = Math.max(0, Math.floor(cy / TILE) - 1);
    const y1 = Math.min(t.h - 1, Math.ceil((cy + h) / TILE) + 1);
    const breeze = Math.floor(this.clock * 1.4);
    for (let y = y0; y <= y1; y++)
      for (const p of this.scenery[y]) {
        if (p.x < cx - 14 || p.x > cx + w + 14) continue;
        list.push({
          y: p.y,
          f: () => {
            if (p.kind === 'rock') {
              put(S.rockShadows[p.f], 0, 0, p.x, p.y);
              put(S.rocks[p.f], 0, 0, p.x, p.y);
            } else put(S.reeds, p.f + (((breeze + Math.floor(p.x / 26)) & 3) === 0 ? 4 : 0), 0, p.x, p.y);
          },
        });
      }
    for (const p of sim.props) {
      if (!on(p.x, p.y, 60)) continue;
      const kirk = p.kind === 'kirk';
      put(kirk ? S.kirkShadow : S.wreckShadow, 0, 0, p.x, p.y);
      list.push({ y: p.y + 10, f: () => put(kirk ? S.kirk : S.wreck, 0, 0, p.x, p.y) });
    }
    for (const b of sim.blds) {
      if (!on(b.x, b.y, 80)) continue;
      const side = b.side === 0 ? 0 : 1;
      if (b.kind === 'hq') {
        put(S.yards.hq, 0, 0, b.x, b.y);
        put(S.hqShadow[side], 0, 0, b.x, b.y);
      } else if (b.kind === 'works') {
        put(S.yards.works, 0, 0, b.x, b.y);
        put(S.worksShadow, 0, 0, b.x, b.y);
      }
      list.push({ y: b.y + b.size * 6, f: () => this.building(b, put, dt) });
    }
    for (const u of sim.units) {
      const x = lerp(u.ox, u.x, a);
      const y = lerp(u.oy, u.y, a);
      if (!on(x, y)) continue;
      if (u.side !== 0 && !sim.sees(0, u)) continue;
      list.push({ y, f: () => this.unit(u, x, y, put, cx, cy, dt) });
    }
    list.sort((p, q) => p.y - q.y);
    for (const e of list) e.f();

    this.drawShots(sim, a, cx, cy);
    this.drawFx(cx, cy, dt);
    this.drawGulls(t, cx, cy, dt);
    this.paintFog(t, cx, cy);
    this.drawFlares(sim, cx, cy);
    this.drawOverlay(sim, a, cx, cy, ui, o);
  }

  private building(b: Ent, put: (s: Strip, fx: number, fy: number, x: number, y: number, cut?: number) => void, dt: number) {
    const S = this.S;
    const side = b.side === 0 ? 0 : 1;
    if (b.kind === 'hq') {
      put(S.hq[side], 0, 0, b.x, b.y);
      if (Math.random() < dt * 2.5 && side === 1) this.smoke(b.x + 16, b.y - 50, 1, '#6b6673');
      if (b.hp < b.max * 0.6 && Math.random() < dt * 5) this.smoke(b.x - 8, b.y - 20, 1, '#3a3540');
      if (b.hp < b.max * 0.35 && Math.random() < dt * 4) this.puffs.push({ s: S.boom[0], x: b.x + (Math.random() - 0.5) * 30, y: b.y - 8 - Math.random() * 14, t: 0, fps: 16 });
    } else if (b.kind === 'works') {
      put(S.works, 0, 0, b.x, b.y);
      // The flag comes down as the works change hands.
      const row = b.side === 0 ? 0 : b.side === 1 ? 1 : 2;
      const drop = b.cap * 13;
      const f = Math.floor(this.clock * 7) & 3;
      put({ ...S.flags, ax: 0, ay: 0 }, f, row, b.x + 16, b.y - 32 + drop);
    } else {
      put(S.body.gunpost![side], 0, 0, b.x, b.y);
      if (b.build < 1) return;
      const gun = S.gun.gunpost!;
      put(gun.s[side], headingFrame(b.aim), 0, b.x, b.y - gun.lift);
      if ((this.flashes.get(b.id) ?? 0) > 0) this.flash(b.x + Math.cos(b.aim) * 15, b.y - 6 + Math.sin(b.aim) * 12, put, true);
    }
  }

  private flash(x: number, y: number, put: (s: Strip, fx: number, fy: number, x: number, y: number) => void, big: boolean) {
    put(this.S.boom[0], big ? 0 : 1, 0, x, y);
  }

  private unit(u: Ent, x: number, y: number, put: (s: Strip, fx: number, fy: number, x: number, y: number, cut?: number) => void, cx: number, cy: number, dt: number) {
    const { g, S } = this;
    const side = u.side === 0 ? 0 : 1;
    const lit = (this.flashes.get(u.id) ?? 0) > 0;
    const sunk = u.wet ? (u.def.men ? 3 : 4) : 0;
    if (u.def.men) {
      const squad = u.kind as Squad;
      const ranks = RANKS[squad];
      const alive = Math.max(1, Math.ceil((u.hp / u.max) * ranks.length - 0.05));
      const s = S.men[squad][side];
      const a = u.aim;
      const c = Math.cos(a);
      const dir = Math.abs(c) > 0.42 ? (c > 0 ? 0 : 2) : Math.sin(a) > 0 ? 1 : 3;
      const men = ranks.slice(0, alive).sort((p, q) => p[1] - q[1]);
      if (u.dig > 0.3) this.berm(x, y, u.dig, cx, cy, 11);
      men.forEach(([dx, dy], i) => {
        const f = u.moving ? 1 + (Math.floor(u.gait + i * 0.7) & 1) : 0;
        if (!sunk) {
          g.fillStyle = 'rgba(18,15,26,.35)';
          g.fillRect(Math.round(x + dx) - 2 - cx, Math.round(y + dy) - cy, 6, 2);
        }
        put(s, dir, f, x + dx, y + dy + sunk, sunk + 1);
        if (sunk) this.ripple(x + dx, y + dy, 3, cx, cy);
        if (lit && i === Math.floor(this.clock * 20) % men.length) put(S.boom[0], 0, 0, x + dx + c * 7, y + dy - 6 + Math.sin(a) * 4);
      });
      if (u.hidden && u.side === 0) drawText(g, '...', Math.round(x) - cx, Math.round(y) - 16 - cy, RAMP.player[3]);
      return;
    }
    const body = S.body[u.kind]![side];
    const r = u.def.r;
    if (u.aground) {
      // A trough of wet mud around the keel.
      g.fillStyle = 'rgba(30,38,48,.55)';
      g.beginPath();
      g.ellipse(Math.round(x) - cx, Math.round(y) + 1 - cy, 21, 12, u.hd * 0.3, 0, 7);
      g.fill();
    } else if (!sunk && !u.afloat) {
      g.fillStyle = 'rgba(18,15,26,.34)';
      g.beginPath();
      g.ellipse(Math.round(x) + 2 - cx, Math.round(y) + 2 - cy, r + 1.5, (r + 1) * TILT, 0, 0, 7);
      g.fill();
    }
    if (u.dig > 0.3) this.berm(x, y, u.dig, cx, cy, r + 4);
    const row = u.kind === 'strider' && u.moving ? Math.floor(u.gait * 1.3) & 3 : 0;
    const bob = u.afloat ? Math.round(Math.sin(this.clock * 3 + u.id) * 0.6) : 0;
    put(body, headingFrame(u.hd), row, x, y + sunk + bob, sunk + (sunk ? 3 : 0));
    const gun = S.gun[u.kind];
    if (gun) {
      const bx = x + Math.cos(u.hd) * gun.back;
      const by = y + Math.sin(u.hd) * gun.back * TILT + sunk + bob;
      if (u.kind === 'dredger') {
        const a = Math.atan2(Math.sin(u.aim), Math.cos(u.aim));
        put(gun.s[side], headingFrame(a), 0, bx + 16 * Math.cos(u.hd), by + 16 * Math.sin(u.hd) * TILT - gun.lift);
      } else put(gun.s[side], headingFrame(u.aim), 0, bx, by - gun.lift);
    }
    if (sunk) this.ripple(x, y + 3, r, cx, cy);
    if (lit) {
      const reach = u.kind === 'dredger' ? 30 : u.kind === 'strider' ? 17 : u.kind === 'gunboat' ? 24 : 14;
      const up = (gun?.lift ?? 8) + 4;
      put(S.boom[0], 0, 0, x + Math.cos(u.aim) * reach, y - up + Math.sin(u.aim) * reach * TILT);
    }
    if (u.afloat && u.moving && Math.random() < dt * 14) {
      this.bits.push({ x: x - Math.cos(u.hd) * 8, y: y - Math.sin(u.hd) * 7, z: 0, vx: (Math.random() - 0.5) * 9, vy: (Math.random() - 0.5) * 7, vz: 0, t: 0, life: 0.7, col: WATER[6], size: 2, heavy: false });
    } else if (u.moving && !u.wet && !u.def.men && Math.random() < dt * 4) this.smoke(x - Math.cos(u.hd) * r, y - Math.sin(u.hd) * r, 1, '#a08f7a');
    if (u.hp < u.max * 0.45 && Math.random() < dt * 5) this.smoke(x, y - 8, 1, '#3a3540');
  }

  /** A low ring of sandbags that rises as a unit digs in. */
  private berm(x: number, y: number, k: number, cx: number, cy: number, r: number) {
    const { g } = this;
    const n = Math.round(12 * k);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * 0.5 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.52;
      const px = Math.round(x + Math.cos(a) * r) - cx;
      const py = Math.round(y + Math.sin(a) * r * TILT) - cy;
      g.fillStyle = INK;
      g.fillRect(px - 3, py - 2, 6, 4);
      g.fillStyle = RAMP.bags[3];
      g.fillRect(px - 2, py - 1, 4, 1);
      g.fillStyle = RAMP.bags[1];
      g.fillRect(px - 2, py, 4, 1);
    }
  }

  private ripple(x: number, y: number, r: number, cx: number, cy: number) {
    const { g } = this;
    const px = Math.round(x) - cx;
    const py = Math.round(y) - cy;
    const k = Math.floor(this.clock * 3 + x) & 1;
    g.fillStyle = WATER[6];
    g.fillRect(px - r - k, py, 2, 1);
    g.fillRect(px + r - 1 + k, py, 2, 1);
    g.fillRect(px - r + 2, py + 1, r * 2 - 3, 1);
  }

  private drawShots(sim: Sim, a: number, cx: number, cy: number) {
    const { g } = this;
    for (const p of sim.projs) {
      const k = clamp((p.t + a / 30) / p.T, 0, 1);
      const x = lerp(p.sx, p.tx, k);
      const y = lerp(p.sy, p.ty, k);
      if (sim.vis[sim.nav.tileAt(x, y)] !== 1) continue;
      const arc = p.shot === 'mortar' ? Math.sin(k * Math.PI) * p.T * 46 : 0;
      const lift = 7 * (1 - k) + 3;
      const px = Math.round(x - cx);
      const py = Math.round(y - cy - arc - lift);
      if (p.shot === 'mortar') {
        g.fillStyle = 'rgba(18,15,26,.4)';
        g.fillRect(px - 1, Math.round(y - cy), 3, 2);
        g.fillStyle = INK;
        g.fillRect(px - 2, py - 2, 4, 4);
        g.fillStyle = RAMP.steel[3];
        g.fillRect(px - 1, py - 1, 2, 2);
      } else if (p.shot === 'harpoon') {
        const dx = p.tx - p.sx;
        const dy = p.ty - p.sy;
        const d = Math.hypot(dx, dy) || 1;
        for (let i = 0; i < 7; i++) {
          g.fillStyle = i < 2 ? '#ffffff' : i < 5 ? RAMP.steel[4] : RAMP.wood[3];
          g.fillRect(px - Math.round((dx / d) * i), py - Math.round((dy / d) * i), 1, 1);
        }
      } else {
        g.fillStyle = FIRE[2];
        g.fillRect(px - 1, py - 1, 3, 3);
        g.fillStyle = FIRE[0];
        g.fillRect(px, py, 1, 1);
      }
    }
  }

  private drawFx(cx: number, cy: number, dt: number) {
    const { g } = this;
    for (const [id, t] of this.flashes) {
      if (t - dt <= 0) this.flashes.delete(id);
      else this.flashes.set(id, t - dt);
    }
    for (const t of this.traces) {
      t.t += dt;
      if (t.t < 0) continue;
      const k = t.t / 0.1;
      const n = 5;
      for (let i = 0; i < n; i++) {
        const q = clamp(k + i * 0.05, 0, 1);
        g.fillStyle = i > 2 ? FIRE[0] : FIRE[1];
        g.fillRect(Math.round(lerp(t.x0, t.x1, q)) - cx, Math.round(lerp(t.y0, t.y1, q)) - cy, 1, 1);
      }
    }
    this.traces = this.traces.filter((t) => t.t < 0.1);
    for (const b of this.bits) {
      b.t += dt;
      if (b.t >= 0) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
      }
      if (b.heavy) {
        b.vz -= 190 * dt;
        if (b.z < 0) {
          b.z = 0;
          b.vx = b.vy = b.vz = 0;
        }
      }
      if (b.t < 0) continue;
      if (!b.heavy) g.globalAlpha = b.t > b.life * 0.6 ? 0.35 : 0.7;
      g.fillStyle = b.col;
      if (b.plus) {
        const px = Math.round(b.x) - cx;
        const py = Math.round(b.y - b.z) - cy;
        g.globalAlpha = 1;
        g.fillStyle = INK;
        g.fillRect(px - 2, py - 4, 4, 8);
        g.fillRect(px - 4, py - 2, 8, 4);
        g.fillStyle = b.col;
        g.fillRect(px - 1, py - 3, 2, 6);
        g.fillRect(px - 3, py - 1, 6, 2);
        continue;
      }
      const s = b.heavy ? b.size : b.size + (b.t > b.life * 0.4 ? 1 : 0);
      g.fillRect(Math.round(b.x) - cx, Math.round(b.y - b.z) - cy, s, s);
      g.globalAlpha = 1;
    }
    this.bits = this.bits.filter((b) => b.t < b.life);
    for (const p of this.puffs) {
      p.t += dt;
      const f = Math.floor(p.t * p.fps);
      if (f >= 0 && f < p.s.n) g.drawImage(p.s.c, f * p.s.w, 0, p.s.w, p.s.h, Math.round(p.x) - p.s.ax - cx, Math.round(p.y) - p.s.ay - cy, p.s.w, p.s.h);
    }
    this.puffs = this.puffs.filter((p) => p.t * p.fps < p.s.n);
  }

  /** Burning stars on parachutes, drifting down as they run out. */
  private drawFlares(sim: Sim, cx: number, cy: number) {
    const { g } = this;
    for (const f of sim.flares) {
      const x = Math.round(f.x + Math.sin(f.t * 1.4) * 3) - cx;
      const y = Math.round(f.y - 14 - f.t * 3.2) - cy;
      const r = 3 + (Math.floor(this.clock * 9) & 1);
      g.drawImage(glow(), Math.round(f.x) - cx - GLOW, Math.round(f.y) - cy - Math.round(GLOW * TILT));
      g.globalAlpha = 1;
      g.fillStyle = FIRE[1];
      g.fillRect(x - r - 2, y, r * 2 + 5, 1);
      g.fillRect(x, y - r - 2, 1, r * 2 + 5);
      g.fillStyle = FIRE[0];
      g.fillRect(x - 1, y - 1, 3, 3);
      g.fillStyle = '#d8d0ba';
      g.fillRect(x - 3, y - 10, 7, 2);
      g.fillRect(x - 2, y - 11, 5, 1);
    }
  }

  /** A dashed ring on the ground. */
  private ring(x: number, y: number, r: number, col: string, spin: number) {
    const { g } = this;
    const n = Math.max(24, Math.round(r * 5));
    for (const p of [1, 0]) {
      g.fillStyle = p ? INK : col;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        if (Math.sin(a * 12 + spin) < -0.25) continue;
        g.fillRect(Math.round(x + Math.cos(a) * r) - p, Math.round(y + Math.sin(a) * r * TILT) - p, 1 + p * 2, 1 + p * 2);
      }
    }
  }

  /** Gulls drift over the field and take no interest in the war. */
  drawGulls(t: Terrain, cx: number, cy: number, dt: number) {
    const { g } = this;
    for (const b of this.gulls) {
      if (!this.calm) {
        b.a += Math.sin(this.clock * b.r + b.h) * dt * 0.7;
        b.x += Math.cos(b.a) * b.v * dt;
        b.y += Math.sin(b.a) * b.v * dt * 0.8;
        if (b.x < -60) b.x = t.pw + 50;
        if (b.x > t.pw + 60) b.x = -50;
        if (b.y < -60) b.y = t.ph + 50;
        if (b.y > t.ph + 60) b.y = -50;
      }
      const x = Math.round(b.x) - cx;
      const y = Math.round(b.y) - cy;
      if (x < -10 || y < -10 || x > this.w + 10 || y > this.h + 50) continue;
      // A few flaps, then a long glide.
      const f = Math.floor(this.clock * 7 + b.h) % 14;
      const wing = f > 7 ? GLIDE : f % 4 < 2 ? RISE : FALL;
      g.fillStyle = 'rgba(18,15,26,.25)';
      g.fillRect(x - 2, y, 5, 1);
      const z = Math.round(y - b.h);
      wing.forEach((dy, i) => {
        for (const s of i ? [-1, 1] : [1]) {
          g.fillStyle = i === wing.length - 1 ? '#5b5f69' : '#f4f1e4';
          g.fillRect(x + i * s, z + dy, 1, 1);
        }
      });
      g.fillStyle = '#f4f1e4';
      g.fillRect(x, z + 1, 1, 1);
    }
  }

  // --------------------------------------------------------------- overlay

  private brackets(x: number, y: number, rw: number, rh: number, col: string, low = false) {
    const { g } = this;
    for (const pass of [1, 0]) {
      g.fillStyle = pass ? INK : col;
      const p = pass;
      for (const sx of [-1, 1])
        for (const sy of low ? [1] : [-1, 1]) {
          const px = x + sx * rw;
          const py = y + sy * rh;
          g.fillRect(Math.min(px, px - sx * 3) - p, py - p, 4 + p * 2, 1 + p * 2);
          g.fillRect(px - p, Math.min(py, py - sy * 3) - p, 1 + p * 2, 4 + p * 2);
        }
    }
  }

  private bar(x: number, y: number, w: number, k: number, side: number) {
    const { g } = this;
    g.fillStyle = INK;
    g.fillRect(x - w / 2 - 1, y - 1, w + 2, 4);
    g.fillStyle = side === 1 ? RAMP.enemy[2] : k > 0.6 ? '#8fb84e' : k > 0.3 ? RAMP.player[2] : '#d8502f';
    g.fillRect(x - w / 2, y, Math.max(1, Math.round(w * k)), 2);
  }

  private drawOverlay(sim: Sim, a: number, cx: number, cy: number, dt: number, o: Overlay) {
    const { g } = this;
    for (const e of [...sim.blds, ...sim.units]) {
      if (e.side !== 0 && e.kind !== 'works' && !sim.sees(0, e)) continue;
      const x = Math.round(lerp(e.ox, e.x, a)) - cx;
      const y = Math.round(lerp(e.oy, e.y, a)) - cy;
      if (x < -60 || y < -60 || x > this.w + 60 || y > this.h + 60) continue;
      const picked = o.sel.has(e.id);
      const r = e.building ? e.size * 8 : e.def.men ? 9 : e.def.boat ? 19 : e.def.r + 2;
      const up = e.building ? (e.kind === 'hq' ? 50 : e.kind === 'works' ? 36 : 16) : e.def.men ? 15 : e.kind === 'strider' ? 23 : e.kind === 'gunboat' ? 24 : e.kind === 'dredger' ? 46 : 14;
      const mid = e.building ? 0 : -4;
      if (picked) this.brackets(x, y + mid, r + 2, r + 1, '#f6efcf', o.sel.size > 4);
      else if (o.hover === e.id) this.brackets(x, y + mid, r + 2, r + 1, e.side === 1 ? RAMP.enemy[3] : '#f6efcf');
      if (e.kind === 'works') {
        if (e.cap > 0.01) this.progress(x, y - 36, e.cap, e.capBy === 0 ? RAMP.player[2] : RAMP.enemy[2]);
        continue;
      }
      if (e.build < 1) this.progress(x, y - 14, e.build, RAMP.player[3]);
      else if (e.hp < e.max - 0.5 || (picked && o.sel.size === 1)) this.bar(x, y - up - 4, Math.max(12, Math.min(40, r * 2 - 2)), e.hp / e.max, e.side);
      if (e.rank && !e.building) {
        g.fillStyle = INK;
        g.fillRect(x + r - 1, y - up - 4, 5, e.rank * 3 + 2);
        g.fillStyle = RAMP.player[4];
        for (let i = 0; i < e.rank; i++) {
          g.fillRect(x + r, y - up - 2 + i * 3, 1, 1);
          g.fillRect(x + r + 1, y - up - 3 + i * 3, 1, 1);
          g.fillRect(x + r + 2, y - up - 2 + i * 3, 1, 1);
        }
      }
    }
    for (const m of this.markers) {
      m.t += dt;
      const k = m.t / 0.45;
      const d = Math.round(9 * (1 - k) + 2);
      const x = Math.round(m.x) - cx;
      const y = Math.round(m.y) - cy;
      for (const p of [1, 0]) {
        g.fillStyle = p ? INK : m.hostile ? RAMP.enemy[3] : RAMP.player[3];
        for (const [sx, sy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ])
          g.fillRect(x + sx * d - 1 - p, y + sy * d - 1 - p, 2 + p * 2, 2 + p * 2);
      }
    }
    this.markers = this.markers.filter((m) => m.t < 0.45);
    for (const t of this.texts) {
      t.t += dt;
      const x = clamp(Math.round(t.x) - cx, 10, this.w - 10);
      drawText(g, t.s, x, Math.round(t.y - t.t * 13) - cy, t.t > 0.8 ? RAMP.player[2] : RAMP.player[4]);
    }
    this.texts = this.texts.filter((t) => t.t < 1.2);
    for (const d of sim.dykes) this.progress(d.x * TILE + TILE - cx, d.y * TILE + TILE - cy, d.t / TOOLS.dyke.time, RAMP.player[3]);
    for (const s of sim.salvos) {
      const foe = s.side === 1;
      const r = TOOLS.salvo.r * TILE;
      this.ring(Math.round(s.x) - cx, Math.round(s.y) - cy, r + (foe ? 4 + Math.round(Math.sin(this.clock * 12) * 2) : 0), foe ? RAMP.enemy[3] : RAMP.player[3], this.clock * 5);
      if (foe) drawText(g, '!!!', Math.round(s.x) - cx, Math.round(s.y) - 3 - cy, RAMP.enemy[4]);
    }
    this.drawRoute(sim.units.filter((u) => u.side === 0 && o.sel.has(u.id) && u.plan.length > 0), cx, cy);
    if (o.site && o.site.tool !== 'gunpost') {
      const { tool, ok } = o.site;
      const col = ok ? '#c9e08a' : '#f08a6a';
      const x = Math.round(o.site.x) - cx;
      const y = Math.round(o.site.y) - cy;
      if (tool === 'dyke') {
        const bx = (Math.floor(o.site.x / TILE) & ~1) * TILE - cx;
        const by = (Math.floor(o.site.y / TILE) & ~1) * TILE - cy;
        g.globalAlpha = 0.45;
        g.fillStyle = ok ? '#8fb84e' : '#d8502f';
        g.fillRect(bx, by, TILE * 2, TILE * 2);
        g.globalAlpha = 1;
        this.brackets(bx + TILE, by + TILE, TILE + 2, TILE + 2, col);
      } else if (tool === 'mine') {
        g.globalAlpha = 0.85;
        g.drawImage(this.S.mine.c, x - this.S.mine.ax, y + 1 - this.S.mine.ay);
        g.globalAlpha = 1;
        this.ring(x, y, TOOLS.mine.r * TILE, col, 0);
      } else this.ring(x, y, TOOLS[tool].r * TILE, col, this.blink * 3);
    } else if (o.site) {
      const x = Math.floor(o.site.x / TILE) * TILE - cx;
      const y = Math.floor(o.site.y / TILE) * TILE - cy;
      g.globalAlpha = 0.8;
      const s = this.S.body.gunpost![0];
      g.drawImage(s.c, x + 8 - s.ax, y + 8 - s.ay);
      g.globalAlpha = 0.45;
      g.fillStyle = o.site.ok ? '#8fb84e' : '#d8502f';
      g.fillRect(x, y, TILE, TILE);
      g.globalAlpha = 1;
      this.brackets(x + 8, y + 8, 10, 10, o.site.ok ? '#c9e08a' : '#f08a6a');
    }
    if (o.box) {
      const x = Math.min(o.box.x0, o.box.x1) - cx;
      const y = Math.min(o.box.y0, o.box.y1) - cy;
      const bw = Math.abs(o.box.x1 - o.box.x0);
      const bh = Math.abs(o.box.y1 - o.box.y0);
      for (const p of [1, 0]) {
        g.strokeStyle = p ? INK : '#f6efcf';
        g.lineWidth = 1;
        g.strokeRect(Math.round(x) + 0.5 + p, Math.round(y) + 0.5 + p, Math.round(bw), Math.round(bh));
      }
    }
    if (o.cross) {
      const x = Math.round(o.cross.x) - cx;
      const y = Math.round(o.cross.y) - cy;
      const d = o.aiming ? 5 + (Math.floor(this.blink * 5) & 1) : 5;
      for (const p of [1, 0]) {
        g.fillStyle = p ? INK : o.aiming ? RAMP.enemy[3] : RAMP.player[4];
        g.fillRect(x - d - 3 - p, y - p, 4 + p * 2, 1 + p * 2);
        g.fillRect(x + d - p, y - p, 4 + p * 2, 1 + p * 2);
        g.fillRect(x - p, y - d - 3 - p, 1 + p * 2, 4 + p * 2);
        g.fillRect(x - p, y + d - p, 1 + p * 2, 4 + p * 2);
      }
    }
  }

  /** One line for the whole group: from where it is, through every point it still has to visit. */
  private drawRoute(list: Ent[], cx: number, cy: number) {
    if (!list.length) return;
    const { g } = this;
    const mean = (of: { x: number; y: number }[]) => ({ x: of.reduce((s, p) => s + p.x, 0) / of.length, y: of.reduce((s, p) => s + p.y, 0) / of.length });
    const stops = [{ ...mean(list), hostile: false }];
    for (let k = -1; k < 12; k++) {
      const legs = list.map((u) => (k < 0 ? u.order : u.plan[k])).filter(Boolean);
      if (!legs.length) break;
      stops.push({ ...mean(legs), hostile: legs[0].t === 'attack' || legs[0].t === 'advance' });
    }
    for (let k = 1; k < stops.length; k++) {
      const a = stops[k - 1];
      const b = stops[k];
      const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 4));
      for (let i = 1; i < n; i++) {
        if ((i - Math.floor(this.blink * 6) + 6000) % 3 === 0) continue;
        const x = Math.round(lerp(a.x, b.x, i / n)) - cx;
        const y = Math.round(lerp(a.y, b.y, i / n)) - cy;
        g.fillStyle = INK;
        g.fillRect(x - 1, y - 1, 4, 4);
        g.fillStyle = RAMP.player[4];
        g.fillRect(x, y, 2, 2);
      }
    }
    for (let k = 1; k < stops.length; k++) {
      const x = Math.round(stops[k].x) - cx;
      const y = Math.round(stops[k].y) - cy;
      g.fillStyle = INK;
      g.fillRect(x - 5, y - 5, 11, 11);
      g.fillStyle = stops[k].hostile ? RAMP.enemy[3] : RAMP.player[3];
      g.fillRect(x - 4, y - 4, 9, 9);
      drawText(g, String(k), x + 1, y - 2, '#ffffff');
    }
  }

  private progress(x: number, y: number, k: number, col: string) {
    const { g } = this;
    g.fillStyle = INK;
    g.fillRect(x - 13, y - 1, 26, 5);
    g.fillStyle = col;
    g.fillRect(x - 12, y, Math.round(24 * clamp(k, 0, 1)), 3);
  }
}

export { HEADINGS };
