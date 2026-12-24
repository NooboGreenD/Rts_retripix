import { HIGH, Mat, TILE, type Terrain } from './terrain';

/** Movement classes: tracked and foot, floating, long-legged, and boats. */
export const enum Move {
  Ground,
  Float,
  Stilt,
  Boat,
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];

/** Returned instead of a tile when a path has to wait for the next step. */
export const LATER = -2;
const WORK = 3000;

interface Field {
  cost: Float32Array;
  version: number;
  used: number;
  /** False while it only reaches as far as the first unit that asked. */
  full: boolean;
}

/**
 * Flow fields over the tile grid. A field stores the walking cost from every
 * tile to one goal, so any number of units can share it and nobody gets lost
 * when shoved off course. Fields refresh as the tide changes the costs.
 */
export class Nav {
  readonly w: number;
  readonly h: number;
  version = 0;
  private terrain: Terrain;
  private costs: Float32Array[];
  private comps: Int16Array[] = [];
  private fields = new Map<number, Field>();
  private tick = 0;
  private budget = 0;
  /** Tiles visited this step, so a crowd asking for paths at once cannot stall a frame. */
  private work = 0;
  readonly blocked: Uint8Array;
  readonly flooded: Uint8Array;
  private heapI: Int32Array;
  private heapP: Float32Array;
  /** Where boats can go when the water is highest. */
  private sea: Float32Array;
  private open0 = 0;
  private seen: Uint8Array;

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.w = terrain.w;
    this.h = terrain.h;
    const n = this.w * this.h;
    this.costs = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    this.sea = new Float32Array(n);
    this.seen = new Uint8Array(n);
    this.blocked = new Uint8Array(n);
    this.flooded = new Uint8Array(n);
    this.heapI = new Int32Array(n * 8 + 8);
    this.heapP = new Float32Array(n * 8 + 8);
  }

  /** Recompute tile costs for a water level. Cost 0 means impassable. */
  rebuild(level: number, relink: boolean) {
    const { tile, tileH } = this.terrain;
    for (let i = 0; i < tile.length; i++) {
      const m = tile[i];
      const wet = m === Mat.Deep || tileH[i] < level;
      this.flooded[i] = wet ? 1 : 0;
      if (this.blocked[i] || m === Mat.Rock) {
        this.costs[0][i] = this.costs[1][i] = this.costs[2][i] = this.costs[3][i] = this.sea[i] = 0;
        continue;
      }
      const base = m === Mat.Dyke ? 0.85 : m === Mat.Reeds ? 1.15 : m === Mat.Flat ? 1.1 : 1;
      this.costs[Move.Ground][i] = m === Mat.Deep ? 0 : wet ? 3.2 : base;
      this.costs[Move.Float][i] = wet ? 0.85 : base;
      this.costs[Move.Stilt][i] = m === Mat.Deep ? 0 : base;
      this.costs[Move.Boat][i] = m === Mat.Deep ? 0.8 : wet ? 1 : 0;
      this.sea[i] = m === Mat.Deep || tileH[i] < HIGH - 4 ? 1 : 0;
    }
    this.version++;
    if (relink || !this.comps.length) this.link();
  }

  /** Label connected regions so orders never target unreachable ground. */
  private link() {
    this.comps = [this.costs[0], this.costs[1], this.costs[2], this.sea].map((cost) => {
      const comp = new Int16Array(cost.length).fill(-1);
      const stack: number[] = [];
      let id = 0;
      for (let s = 0; s < cost.length; s++) {
        if (comp[s] >= 0 || cost[s] === 0) continue;
        comp[s] = id;
        stack.push(s);
        while (stack.length) {
          const i = stack.pop()!;
          const x = i % this.w;
          const y = (i / this.w) | 0;
          for (let d = 0; d < 8; d += 2) {
            const nx = x + DX[d];
            const ny = y + DY[d];
            if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
            const j = ny * this.w + nx;
            if (comp[j] < 0 && cost[j] > 0) {
              comp[j] = id;
              stack.push(j);
            }
          }
        }
        id++;
      }
      return comp;
    });
    // The open sea is whichever stretch of water is largest.
    const size = new Map<number, number>();
    for (const c of this.comps[Move.Boat]) if (c >= 0) size.set(c, (size.get(c) ?? 0) + 1);
    this.open0 = [...size].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
  }

  /** The nearest deep water that joins the open sea. */
  harbour(x: number, y: number) {
    let best = -1;
    let bd = Infinity;
    const comp = this.comps[Move.Boat];
    for (let i = 0; i < comp.length; i++) {
      if (comp[i] !== this.open0 || this.terrain.tile[i] !== Mat.Deep) continue;
      const tx = i % this.w;
      const ty = (i / this.w) | 0;
      if (tx < 1 || ty < 1 || tx > this.w - 2 || ty > this.h - 2) continue;
      const d = (tx * TILE + 8 - x) ** 2 + (ty * TILE + 8 - y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /** The tile closest to a point that can be reached with the water as it is. */
  reach(cls: Move, x: number, y: number, from: number) {
    const cost = this.costs[cls];
    if (cost[from] === 0) return -1;
    const { w, h, seen, heapI: q } = this;
    seen.fill(0);
    let n = 0;
    q[n++] = from;
    seen[from] = 1;
    let best = from;
    let bd = Infinity;
    for (let k = 0; k < n; k++) {
      const i = q[k];
      const tx = i % w;
      const ty = (i / w) | 0;
      const d = (tx * TILE + 8 - x) ** 2 + (ty * TILE + 8 - y) ** 2;
      if (d < bd && tx > 0 && ty > 0 && tx < w - 1 && ty < h - 1) {
        bd = d;
        best = i;
      }
      for (let e = 0; e < 8; e += 2) {
        const nx = tx + DX[e];
        const ny = ty + DY[e];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen[j] || cost[j] === 0) continue;
        seen[j] = 1;
        q[n++] = j;
      }
    }
    return best;
  }

  /** Could this unit ever stand here? For boats that means at high water. */
  fits(cls: Move, x: number, y: number) {
    if (cls !== Move.Boat) return this.passable(cls, x, y);
    if (x < 12 || y < 12 || x > this.w * TILE - 12 || y > this.h * TILE - 12) return false;
    return this.sea[this.tileAt(x, y)] > 0;
  }

  tileAt(x: number, y: number) {
    const tx = x < 0 ? 0 : x >= this.w * TILE ? this.w - 1 : (x / TILE) | 0;
    const ty = y < 0 ? 0 : y >= this.h * TILE ? this.h - 1 : (y / TILE) | 0;
    return ty * this.w + tx;
  }

  open(cls: Move, i: number) {
    return this.costs[cls][i] > 0;
  }

  passable(cls: Move, x: number, y: number) {
    if (x < 4 || y < 4 || x > this.w * TILE - 4 || y > this.h * TILE - 4) return false;
    return this.costs[cls][this.tileAt(x, y)] > 0;
  }

  /** Nearest open tile to a point that is reachable from `from`. */
  nearest(cls: Move, x: number, y: number, from: number, max = 14): number {
    const comp = this.comps[cls];
    let home = comp[from];
    if (home < 0) {
      for (let d = 0; d < 8 && home < 0; d++) {
        const j = from + DX[d] + DY[d] * this.w;
        if (j >= 0 && j < comp.length) home = comp[j];
      }
    }
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    let best = -1;
    let bd = Infinity;
    for (let r = 0; r <= max; r++) {
      if (best >= 0 && r * TILE > Math.sqrt(bd) + TILE) break;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
          const j = ny * this.w + nx;
          if (comp[j] !== home || home < 0) continue;
          const d = (nx * TILE + 8 - x) ** 2 + (ny * TILE + 8 - y) ** 2;
          if (d < bd) {
            bd = d;
            best = j;
          }
        }
      }
    }
    return best;
  }

  /** Call once per simulation step. Limits how many fields refresh at once. */
  begin() {
    this.tick++;
    this.budget = 3;
    this.work = 0;
    if (this.tick % 90 === 0) {
      for (const [k, f] of this.fields) if (this.tick - f.used > 150) this.fields.delete(k);
    }
  }

  /** Costs to a goal, or null when this step has done enough path work. */
  private field(cls: Move, goal: number, from: number): Float32Array | null {
    const key = goal * 4 + cls;
    let f = this.fields.get(key);
    if (this.work > WORK && (!f || (!f.full && f.cost[from] === Infinity))) return null;
    if (!f) {
      f = { cost: this.solve(cls, goal, from), version: this.version, used: this.tick, full: false };
      this.fields.set(key, f);
    } else if (!f.full && f.cost[from] === Infinity) {
      f.cost = this.solve(cls, goal, -1);
      f.version = this.version;
      f.full = true;
    } else if (f.version !== this.version && this.budget > 0) {
      this.budget--;
      f.cost = this.solve(cls, goal, f.full ? -1 : from);
      f.version = this.version;
    }
    f.used = this.tick;
    return f.cost;
  }

  /** Spread out from the goal, stopping early once `stop` has been reached. */
  private solve(cls: Move, goal: number, stop: number) {
    const { w, h, heapI, heapP } = this;
    const cost = this.costs[cls];
    const out = new Float32Array(cost.length).fill(Infinity);
    let n = 0;
    const push = (i: number, p: number) => {
      let c = n++;
      while (c > 0) {
        const q = (c - 1) >> 1;
        if (heapP[q] <= p) break;
        heapP[c] = heapP[q];
        heapI[c] = heapI[q];
        c = q;
      }
      heapP[c] = p;
      heapI[c] = i;
    };
    out[goal] = 0;
    push(goal, 0);
    while (n > 0) {
      const i = heapI[0];
      const p = heapP[0];
      const li = heapI[--n];
      const lp = heapP[n];
      let c = 0;
      for (;;) {
        let k = c * 2 + 1;
        if (k >= n) break;
        if (k + 1 < n && heapP[k + 1] < heapP[k]) k++;
        if (heapP[k] >= lp) break;
        heapP[c] = heapP[k];
        heapI[c] = heapI[k];
        c = k;
      }
      heapP[c] = lp;
      heapI[c] = li;
      if (p > out[i]) continue;
      this.work++;
      if (i === stop) break;
      const x = i % w;
      const y = (i / w) | 0;
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (cost[j] === 0) continue;
        const diag = d & 1;
        // No cutting corners past walls or deep water.
        if (diag && (cost[y * w + nx] === 0 || cost[ny * w + x] === 0)) continue;
        const q = p + (diag ? 1.4142 : 1) * (cost[i] + cost[j]) * 0.5;
        if (q < out[j]) {
          out[j] = q;
          push(j, q);
        }
      }
    }
    return out;
  }

  /** Walk the field from a point and return the furthest tile in a clear line. */
  next(cls: Move, goal: number, x: number, y: number): number {
    const f = this.field(cls, goal, this.tileAt(x, y));
    if (!f) return LATER;
    const { w, h } = this;
    const cost = this.costs[cls];
    let i = this.tileAt(x, y);
    let best = -1;
    let cap = Math.max(cost[i], 1.2);
    for (let step = 0; step < 8 && i !== goal; step++) {
      const cx = i % w;
      const cy = (i / w) | 0;
      let bi = -1;
      let bc = f[i];
      for (let d = 0; d < 8; d++) {
        const nx = cx + DX[d];
        const ny = cy + DY[d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (d & 1 && (cost[cy * w + nx] === 0 || cost[ny * w + cx] === 0)) continue;
        if (f[j] < bc) {
          bc = f[j];
          bi = j;
        }
      }
      if (bi < 0) break;
      i = bi;
      cap = Math.max(cap, cost[i]);
      if (step === 0) best = i;
      else if (this.clear(cls, x, y, (i % w) * TILE + 8, ((i / w) | 0) * TILE + 8, cap)) best = i;
      else break;
    }
    return best;
  }

  /** Is a straight walk open the whole way, with room for shoulders? */
  clear(cls: Move, x0: number, y0: number, x1: number, y1: number, cap = 1.2) {
    const cost = this.costs[cls];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1) return true;
    const n = Math.ceil(d / 6);
    const ox = (-dy / d) * 5;
    const oy = (dx / d) * 5;
    for (let k = 1; k <= n; k++) {
      const x = x0 + (dx * k) / n;
      const y = y0 + (dy * k) / n;
      for (let s = -1; s <= 1; s += 2) {
        const c = cost[this.tileAt(x + ox * s, y + oy * s)];
        if (c === 0 || c > cap) return false;
      }
    }
    return true;
  }
}
