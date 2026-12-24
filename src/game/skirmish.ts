import { t, type Both, type Key } from '../i18n';
import { ROSTER, TOOL_ORDER, type Kind } from './defs';
import type { EnemyPlan, Mission } from './missions';
import { Rng, clamp, hyp, noise } from './util';

/** Settings for a one-off battle. The seed alone decides the map. */
export interface Duel {
  mode: 'battle' | 'siege';
  land: 0 | 1 | 2 | 3;
  size: 0 | 1 | 2;
  foe: 0 | 1 | 2;
  tide: 0 | 1 | 2;
  seed: number;
}
export const NEW_DUEL: Duel = { mode: 'battle', land: 1, size: 1, foe: 0, tide: 1, seed: 1204 };

const SIZES: [number, number][] = [
  [20, 18],
  [25, 21],
  [30, 24],
];
const DRY = '."=';

class Sheet {
  readonly g: string[][];
  readonly w: number;
  readonly h: number;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.g = Array.from({ length: h }, () => Array<string>(w).fill(','));
  }
  in(x: number, y: number) {
    return x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1;
  }
  each(f: (x: number, y: number, c: string) => string | void) {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = f(x, y, this.g[y][x]);
        if (c) this.g[y][x] = c;
      }
  }
  /** An island of sand with a skirt of high mud. */
  isle(cx: number, cy: number, rx: number, ry: number, seed: number) {
    this.each((x, y, c) => {
      const d = Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2) + (noise(x / 1.7, y / 1.7, seed) - 0.5) * 0.45;
      if (d < 1) return c === '=' ? c : '.';
      if (d < 1 + 1.15 / Math.min(rx, ry) && (c === ',' || c === '~')) return '-';
    });
  }
  put(x: number, y: number, c: string) {
    this.g[Math.round(y)][Math.round(x)] = c;
  }
  at(x: number, y: number) {
    return this.g[Math.round(y)]?.[Math.round(x)] ?? '~';
  }
  /** Sea all round, with a ragged second ring. */
  rim(seed: number) {
    this.each((x, y, c) => {
      const d = Math.min(x, y, this.w - 1 - x, this.h - 1 - y);
      if (d === 0) return '~';
      if (d === 1 && !DRY.includes(c) && noise(x / 2.2, y / 2.2, seed) > 0.46) return '~';
    });
  }
  reeds(seed: number) {
    this.each((x, y, c) => (c === '.' && noise(x / 1.9, y / 1.9, seed) > 0.61 ? '"' : undefined));
  }
  rows() {
    return this.g.map((r) => r.join(''));
  }
}

/** Can someone on foot get from the station to every place that matters? */
function joined(rows: string[]) {
  const w = rows[0].length;
  const h = rows.length;
  const walk = (x: number, y: number) => ',-."='.includes(rows[y]?.[x] ?? '~');
  const marks: [number, number][] = [];
  let start: [number, number] | null = null;
  rows.forEach((r, y) =>
    [...r].forEach((c, x) => {
      if (c === 'H') start = [x, y];
      else if ('ES1234'.includes(c)) marks.push([x, y]);
    }),
  );
  if (!start) return false;
  const seen = new Set<number>();
  const todo: [number, number][] = [start];
  while (todo.length) {
    const [x, y] = todo.pop()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const k = (y + dy) * w + x + dx;
      if (x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h || seen.has(k) || !walk(x + dx, y + dy)) continue;
      seen.add(k);
      todo.push([x + dx, y + dy]);
    }
  }
  return marks.every(([x, y]) => [1, -1].some((d) => seen.has(y * w + x + d) || seen.has((y + d) * w + x)));
}

/** A battle map: both halves are the same, turned half a circle. */
function battleMap(d: Duel, k: number): string[] {
  const s = d.seed * 13 + d.land * 101 + k * 7;
  const rng = new Rng(s * 977 + d.size);
  const [w, h] = SIZES[d.size];
  const m = new Sheet(w, h);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const both = (f: (x: number, y: number) => void, x: number, y: number) => {
    f(x, y);
    f(w - 1 - x, h - 1 - y);
  };
  const even = (x: number, y: number, q: number, n: number) => (noise(x / q, y / q, s + n) + noise((w - 1 - x) / q, (h - 1 - y) / q, s + n)) / 2;
  const left = rng.next() < 0.5;
  const hx = left ? 4 : w - 5;
  const hy = h - 5;
  const len = hyp(cx - hx, cy - hy);
  const ux = (cx - hx) / len;
  const uy = (cy - hy) / len;
  // How far along the line between the bases, and how far to the side of it.
  const along = (x: number, y: number) => (x - cx) * ux + (y - cy) * uy;
  const aside = (x: number, y: number) => (x - cx) * -uy + (y - cy) * ux;
  const wob = (v: number) => (noise(v / 3.2 + 40, 9, s + 5) - 0.5) * 2.4;

  m.each((x, y) => (even(x, y, 2.6, 1) > 0.56 ? '-' : ','));
  if (d.land === 0) m.each((x, y) => (even(x, y, 2.4, 2) > 0.62 && Math.abs(along(x, y)) < len * 0.75 ? '~' : undefined));
  if (d.land === 2) {
    const fords = d.size ? [0, len * 0.62, -len * 0.62] : [len * 0.42, -len * 0.42];
    m.each((x, y) => {
      const q = aside(x, y);
      if (Math.abs(along(x, y) + wob(Math.abs(q)) * 0.6) > 1.7) return;
      return fords.some((f) => Math.abs(q - f) < 1.5) ? ',' : '~';
    });
  }

  // Neutral islands come in matching pairs.
  const spots: [number, number][] = [
    [hx, hy],
    [w - 1 - hx, h - 1 - hy],
    [cx, cy],
  ];
  const works: [number, number][] = [];
  const turn = rng.next() < 0.5 ? 1 : -1;
  const ha = Math.atan2(uy, ux) + turn * 0.95;
  const home: [number, number] = [clamp(Math.round(hx + Math.cos(ha) * 5.6), 3, w - 4), clamp(Math.round(hy + Math.sin(ha) * 5.6), 3, h - 4)];
  works.push(home);
  spots.push(home, [w - 1 - home[0], h - 1 - home[1]]);
  for (let tries = 0; works.length < 2 + d.size && tries < 200; tries++) {
    const x = Math.round(rng.range(3, w - 4));
    const y = Math.round(rng.range(3, h - 4));
    if (hyp(x - cx, y - cy) < 4.2 || (d.land === 2 && Math.abs(along(x, y)) < (d.size ? 3.6 : 3))) continue;
    if (spots.some(([a, b]) => hyp(a - x, b - y) < (d.size ? 5.4 : 4.7))) continue;
    works.push([x, y]);
    spots.push([x, y], [w - 1 - x, h - 1 - y]);
  }
  for (const [x, y] of works) {
    const rx = rng.range(1.7, 2.6);
    const ry = rng.range(1.5, 2.1);
    both((a, b) => m.isle(a, b, rx, ry, s + 11), x, y);
  }
  const middle = d.land !== 2 || d.size === 2;
  if (middle && d.land !== 2) m.isle(cx, cy, 2.6, 2.1, s + 12);
  both((a, b) => m.isle(a, b, 3.7, 3, s + 13), hx, hy);

  if (d.land === 1) m.each((x, y, c) => (Math.abs(aside(x, y) + wob(Math.abs(along(x, y))) * Math.sign(along(x, y) || 1)) < 1 && Math.abs(along(x, y)) < len - 1.6 ? '=' : c === '~' ? ',' : undefined));
  if (d.land === 3) {
    // Two broken walls of rock with gates in them.
    const gate = rng.range(0, 5);
    m.each((x, y, c) => {
      const q = aside(x, y) * Math.sign(along(x, y) || 1);
      if (Math.abs(Math.abs(along(x, y)) - len * 0.42) > 0.75 || DRY.includes(c)) return;
      return (((q + gate) % 5.4) + 5.4) % 5.4 < 3 ? '#' : undefined;
    });
  }
  m.reeds(s + 14);
  m.rim(s + 15);

  const clear = (x: number, y: number) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ('"'.includes(m.at(x + i, y + j))) m.put(x + i, y + j, '.');
  };
  both(clear, hx, hy);
  m.put(hx, hy, 'H');
  m.put(w - 1 - hx, h - 1 - hy, 'E');
  for (const [x, y] of works) both((a, b) => m.put(a, b, 'S'), x, y);
  if (middle && d.land !== 2) m.put(cx, cy + (d.land === 1 ? 2 : 0), 'S');
  if (d.land === 3) both((a, b) => m.at(a, b) !== 'S' && m.put(a, b, 'K'), clamp(Math.round(cx - uy * 4), 3, w - 4), clamp(Math.round(cy + ux * 4), 3, h - 4));
  if (d.foe === 1)
    for (const a of [-0.7, 0.7]) {
      const q = Math.atan2(-uy, -ux) + a;
      const x = w - 1 - hx + Math.cos(q) * 2.6;
      const y = h - 1 - hy + Math.sin(q) * 2.6;
      if (DRY.includes(m.at(x, y))) m.put(x, y, 'G');
    }
  for (let n = 0, tries = 0; n < 1 && tries < 60; tries++) {
    const x = Math.round(rng.range(3, w - 4));
    const y = Math.round(rng.range(3, h - 4));
    if (m.at(x, y) !== ',' || spots.some(([a, b]) => hyp(a - x, b - y) < 3.4)) continue;
    both((a, b) => m.at(a, b) === ',' && m.put(a, b, 'W'), x, y);
    n++;
  }
  return m.rows();
}

/** A siege map: your station in the middle and beaches on four sides. */
function siegeMap(d: Duel, k: number): string[] {
  const s = d.seed * 17 + d.land * 103 + k * 7 + 500;
  const rng = new Rng(s * 991 + d.size);
  const w = [21, 25, 29][d.size];
  const h = [17, 20, 23][d.size];
  const m = new Sheet(w, h);
  const cx = (w - 1) >> 1;
  const cy = (h - 1) >> 1;
  m.each((x, y) => (noise(x / 2.6, y / 2.6, s + 1) > 0.57 ? '-' : ','));
  if (d.land === 0) m.each((x, y) => (noise(x / 2.2, y / 2.2, s + 2) > 0.7 ? '~' : undefined));
  if (d.land === 2) m.each((x, y) => (Math.abs(hyp((x - cx) / 1.25, y - cy) - h * 0.36) < 0.8 && noise(x / 2.4, y / 2.4, s + 3) > 0.42 ? '~' : undefined));
  const works: [number, number][] = [];
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    const x = clamp(Math.round(cx + a * (w * 0.31 + rng.range(-1, 1))), 3, w - 4);
    const y = clamp(Math.round(cy + b * (h * 0.3 + rng.range(-1, 1))), 3, h - 4);
    works.push([x, y]);
    m.isle(x, y, rng.range(1.7, 2.4), rng.range(1.5, 2), s + 11);
  }
  m.isle(cx, cy, 4.4, 3.2, s + 12);
  if (d.land === 1)
    for (const [x, y] of works.slice(0, 2)) {
      const n = 24;
      for (let i = 0; i <= n; i++) m.put(cx + ((x - cx) * i) / n, cy + ((y - cy) * i) / n, '=');
    }
  if (d.land === 3)
    m.each((x, y, c) => {
      const a = Math.atan2(y - cy, (x - cx) / 1.25);
      return !DRY.includes(c) && Math.abs(hyp((x - cx) / 1.25, y - cy) - h * 0.37) < 0.6 && Math.sin(a * 8 + s) > 0.05 ? '#' : undefined;
    });
  m.reeds(s + 14);
  m.rim(s + 15);
  const shore = (x: number, y: number, dx: number, dy: number, c: string) => {
    m.put(x, y, c);
    for (let i = 1; i < 4; i++)
      for (let j = -1; j <= 1; j++) {
        const a = x + dx * i + dy * j;
        const b = y + dy * i + dx * j;
        if (m.in(a, b) && '~#'.includes(m.at(a, b))) m.put(a, b, ',');
      }
  };
  shore(cx, 0, 0, 1, '1');
  shore(w - 1, cy, -1, 0, '2');
  shore(cx, h - 1, 0, -1, '3');
  shore(0, cy, 1, 0, '4');
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (m.at(cx + i, cy + j) === '"') m.put(cx + i, cy + j, '.');
  m.put(cx, cy, 'H');
  m.put(cx - 2, cy - 1, 'g');
  m.put(cx + 2, cy + 1, 'g');
  for (const [x, y] of works) m.put(x, y, 'S');
  return m.rows();
}

export function duelMap(d: Duel): string[] {
  const draw = d.mode === 'siege' ? siegeMap : battleMap;
  let rows = draw(d, 0);
  for (let k = 1; k < 60 && !joined(rows); k++) rows = draw(d, k);
  return rows;
}

const FOES: Pick<EnemyPlan, 'pool' | 'first' | 'every' | 'size' | 'grow' | 'posts' | 'raid' | 'salvo'>[] = [
  { pool: { rifles: 3, harpoons: 2.4, crawler: 3.6, sappers: 0.7, mortar: 0.7, strider: 0.6 }, first: 85, every: 50, size: 5, grow: 1.1 },
  { pool: { rifles: 2, harpoons: 3, crawler: 2.4, sappers: 0.9, mortar: 2, strider: 0.8 }, first: 170, every: 82, size: 9, grow: 1.8, posts: 6, salvo: 105 },
  { pool: { skimmer: 4.4, rifles: 3.2, harpoons: 2, crawler: 1, gunboat: 1.1, mortar: 0.5 }, first: 70, every: 38, size: 3, grow: 0.8, raid: 0.75 },
];

export function duelMission(d: Duel): Mission {
  const siege = d.mode === 'siege';
  const enemy: EnemyPlan = siege
    ? {
        pool: { rifles: 4, harpoons: 2.4, skimmer: 1.6, crawler: 3, sappers: 0.6, mortar: 1, strider: 1, gunboat: 0.8 },
        start: {},
        salt: 0,
        income: 0,
        cap: 60,
        hqHp: 0,
        first: 26,
        every: 30,
        size: 3,
        grow: 0.62,
        smart: 1,
      }
    : { ...FOES[d.foe], start: d.foe === 2 ? { rifles: 3, skimmer: 2 } : { rifles: 3, harpoons: 2, crawler: 1 }, salt: 160, income: 3.6 + d.size * 0.6, cap: 17 + d.size * 4, hqHp: 1800 + d.size * 400, smart: 1 };
  const start: Partial<Record<Kind, number>> = siege ? { rifles: 3, harpoons: 2, sappers: 1, crawler: 1 } : { rifles: 3, harpoons: 2, crawler: 1 };
  return {
    name: duelName(d),
    brief: ['', ''],
    goal: siege ? 'siege' : 'destroy',
    par: [300, 390, 480][d.size],
    period: [106, 82, 60][d.tide],
    seed: d.seed + d.land * 7 + (siege ? 3 : 0),
    salt: siege ? 380 : 260,
    start,
    roster: ROSTER,
    tools: TOOL_ORDER,
    fresh: [],
    enemy,
    mult: 1 + d.size * 0.15,
    map: duelMap(d),
  };
}

/** Both languages at once, so a running battle can switch. */
function duelName(d: Duel): Both {
  if (d.mode === 'siege') return [`Осада, карта ${d.seed}`, `Siege, map ${d.seed}`];
  const land: Both[] = [
    ['Отмели', 'Shoals'],
    ['Дамба', 'Causeway'],
    ['Проток', 'Channel'],
    ['Скалы', 'Rocks'],
  ];
  return [`${land[d.land][0]}, карта ${d.seed}`, `${land[d.land][1]}, map ${d.seed}`];
}

export const foeNote = (d: Duel) => t(`foeNote${d.foe}` as Key);
