import type { Key } from '../i18n';
import { Commander, type BrainState } from './ai';
import {
  BASE_INCOME,
  CREW_CAP,
  DEFS,
  FLARE_TIME,
  GRADES,
  NO_PERKS,
  TOOLS,
  WORKS_INCOME,
  type Def,
  type Grade,
  type GradeDef,
  type Kind,
  type Perks,
  type Power,
  type Shot,
  type Side,
  type Tool,
  type Weapon,
} from './defs';
import type { EnemyPlan, Mission } from './missions';
import { LATER, Move, Nav } from './nav';
import { HIGH, LOW, Mat, SHORE_HIGH, TILE, Terrain } from './terrain';
import { Rng, angDiff, clamp, hyp, smooth } from './util';

export type OrderKind = 'idle' | 'move' | 'advance' | 'attack' | 'capture';
export interface Order {
  t: OrderKind;
  x: number;
  y: number;
  id: number;
  /** Tile the whole group heads for, so they can share one path. */
  hub: number;
}

export interface Ent {
  id: number;
  kind: Kind;
  def: Def;
  side: Side;
  cls: Move;
  x: number;
  y: number;
  /** Position last step, for smooth drawing between steps. */
  ox: number;
  oy: number;
  /** Heading of the body and of the gun. */
  hd: number;
  aim: number;
  hp: number;
  max: number;
  dead: boolean;
  order: Order;
  /** Orders to follow once this one is done. */
  plan: Order[];
  /** Where to stand when idle. */
  gx: number;
  gy: number;
  /** Current waypoint. */
  wx: number;
  wy: number;
  wt: number;
  goal: number;
  gk: number;
  gv: number;
  stuck: number;
  tgt: number;
  cool: number;
  scan: number;
  lastFire: number;
  lastHit: number;
  digging: boolean;
  dig: number;
  moving: boolean;
  gait: number;
  /** Wading: slow and easy to hit. */
  wet: boolean;
  afloat: boolean;
  /** A boat the tide has left behind. */
  aground: boolean;
  /** Who the sappers are working on. */
  mend: number;
  reeds: boolean;
  high: boolean;
  /** Concealed from the other side. */
  hidden: boolean;
  xp: number;
  rank: number;
  role: '' | 'cap' | 'wave' | 'boss';
  goalId: number;
  building: boolean;
  tx: number;
  ty: number;
  size: number;
  /** 0..1 while under construction. */
  build: number;
  cap: number;
  capBy: Side;
}

export interface Proj {
  shot: Shot;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number;
  T: number;
  w: Weapon;
  side: Side;
  from: number;
  tgt: number;
  mul: number;
}

export interface Prop {
  kind: 'kirk' | 'wreck';
  x: number;
  y: number;
}
export interface Mine {
  x: number;
  y: number;
  side: Side;
  /** Seconds until it is live. */
  t: number;
}
export interface Dyke {
  /** Top-left tile of a 2x2 block. */
  x: number;
  y: number;
  t: number;
  n: number;
}
export interface Salvo {
  x: number;
  y: number;
  t: number;
  n: number;
  side: 0 | 1;
}

export type Ev =
  | { t: 'shot'; shot: Shot; kind: Kind; x: number; y: number; tx: number; ty: number; ang: number; id: number }
  | { t: 'hit'; shot: Shot; x: number; y: number; water: boolean }
  | { t: 'die'; kind: Kind; side: Side; x: number; y: number; hd: number; water: boolean }
  | { t: 'score'; n: number; x: number; y: number }
  | { t: 'msg'; key: Key; tone: 'info' | 'good' | 'bad'; kind?: Kind; n?: number }
  | { t: 'cap'; side: Side; x: number; y: number }
  | { t: 'ready'; kind: Kind; x: number; y: number }
  | { t: 'built'; tool: 'gunpost' | 'dyke'; x: number; y: number }
  | { t: 'cast'; power: Power; x: number; y: number }
  | { t: 'heal'; x: number; y: number; big: boolean }
  | { t: 'warn'; x: number; y: number }
  | { t: 'under'; x: number; y: number }
  | { t: 'tide'; rising: boolean }
  | { t: 'end'; won: boolean };

export interface Job {
  kind: Kind;
  left: number;
  total: number;
}

type FrozenEnt = Omit<Ent, 'def'>;
/** A battle on disk. The ground itself is rebuilt from the mission. */
export interface Frozen {
  grade: Grade;
  perks: Perks;
  units: FrozenEnt[];
  blds: FrozenEnt[];
  salt: [number, number];
  queue: [Job[], Job[]];
  rally: { x: number; y: number }[];
  time: number;
  clock: number;
  phase: number;
  tides: number;
  score: number;
  stats: Stats;
  explored: string;
  mines: Mine[];
  dykes: Dyke[];
  raised: [number, number][];
  cds: Record<Power, number>;
  projs: Proj[];
  flares: { x: number; y: number; t: number }[];
  salvos: Salvo[];
  tick: number;
  alarm: number;
  rng: number;
  nextId: number;
  brain: BrainState;
}
export interface Stats {
  kills: number;
  lost: number;
  taken: number;
  trained: number;
}

export type TidePhase = 'low' | 'rising' | 'high' | 'falling';
const PHASES: { name: TidePhase; end: number }[] = [
  { name: 'low', end: 0.36 },
  { name: 'rising', end: 0.53 },
  { name: 'high', end: 0.83 },
  { name: 'falling', end: 1 },
];

const MASS: Partial<Record<Kind, number>> = { crawler: 3, mortar: 3, skimmer: 2, strider: 6, gunboat: 5, dredger: 400 };
const SHELL: Weapon = { shot: 'mortar', dmg: 50, reload: 0, range: 0, splash: 1.5, vs: { soft: 1, light: 0.9, heavy: 0.7, wall: 1.1 } };
const MINE: Weapon = { shot: 'mortar', dmg: 95, reload: 0, range: 0, splash: TOOLS.mine.r, vs: { soft: 1, light: 1, heavy: 0.85, wall: 1 } };
/** How far sappers can work from where they stand, in pixels. */
const REACH = 2.5 * TILE;
const DYKE_STEPS = 8;

/** The enemy's plan, bent to the chosen difficulty. */
function tune(e: EnemyPlan, d: GradeDef): EnemyPlan {
  return {
    ...e,
    income: e.income * d.income,
    salt: e.salt * d.salt,
    cap: Math.round(e.cap * d.army),
    hqHp: e.hqHp * d.hq,
    first: e.first * d.first,
    every: e.every * d.every,
    size: e.size * d.army,
    grow: e.grow * d.army,
    smart: clamp(e.smart + d.smart, 0, 2) as 0 | 1 | 2,
    salvo: e.salvo ? e.salvo * d.every : d.smart > 0 && e.smart === 2 ? 110 : 0,
  };
}

export class Sim {
  readonly mission: Mission;
  readonly grade: Grade;
  readonly diff: GradeDef;
  readonly perks: Perks;
  readonly plan: EnemyPlan;
  readonly terrain: Terrain;
  readonly nav: Nav;
  readonly rng: Rng;
  units: Ent[] = [];
  blds: Ent[] = [];
  projs: Proj[] = [];
  props: Prop[] = [];
  mines: Mine[] = [];
  dykes: Dyke[] = [];
  salvos: Salvo[] = [];
  flares: { x: number; y: number; t: number }[] = [];
  landings: { x: number; y: number }[] = [];
  events: Ev[] = [];
  salt: [number, number];
  queue: [Job[], Job[]] = [[], []];
  rally: { x: number; y: number }[] = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  /** Seconds before each power can be called again. */
  cds: Record<Power, number> = { flare: 0, mend: 0, salvo: 0 };
  time = 0;
  /** Mission clock. Stops when the mission is decided. */
  clock = 0;
  /** Position in the tide cycle, 0..1. */
  phase = 0.02;
  level = LOW;
  tides = 0;
  score = 0;
  stats: Stats = { kills: 0, lost: 0, taken: 0, trained: 0 };
  over: '' | 'won' | 'lost' = '';
  readonly vis: Uint8Array;
  readonly explored: Uint8Array;
  brains: Commander[] = [];
  private raised: [number, number][] = [];
  private byId = new Map<number, Ent>();
  private nextId = 1;
  private tick = 0;
  private navLevel = -99;
  private alarm = -99;

  constructor(mission: Mission, opts: { grade?: Grade; perks?: Perks; terrain?: Terrain; state?: Frozen } = {}) {
    const st = opts.state;
    this.mission = mission;
    this.grade = st?.grade ?? opts.grade ?? 1;
    this.diff = GRADES[this.grade];
    this.perks = st?.perks ?? opts.perks ?? NO_PERKS;
    this.plan = tune(mission.enemy, this.diff);
    this.rng = new Rng(mission.seed * 7919 + this.grade);
    this.terrain = opts.terrain ?? Terrain.fromMap(mission.map, mission.seed);
    this.nav = new Nav(this.terrain);
    const n = this.terrain.w * this.terrain.h;
    this.vis = new Uint8Array(n);
    this.explored = new Uint8Array(n);
    this.salt = [mission.salt + this.perks.stores * 60, this.plan.salt];
    for (const m of this.terrain.marks) {
      if (m.c === 'K' || m.c === 'W') {
        this.block(m.tx, m.ty, 2, 1);
        this.props.push({ kind: m.c === 'K' ? 'kirk' : 'wreck', x: m.tx * TILE + 16, y: m.ty * TILE + 16 });
      } else if (m.c >= '1' && m.c <= '4') this.landings.push({ x: m.tx * TILE + 16, y: m.ty * TILE + 16 });
    }
    const brain = new Commander(this, 1, this.plan);
    this.brains.push(brain);
    if (st) {
      this.thaw(st);
      brain.load(st.brain);
    } else this.deploy();
    this.look();
  }

  /** Put both sides on the map at the start of a mission. */
  private deploy() {
    const { mission, plan, diff } = this;
    let boss: { x: number; y: number } | null = null;
    for (const m of this.terrain.marks) {
      if (m.c === 'H') this.raise('hq', 0, m.tx, m.ty);
      else if (m.c === 'E') this.raise('hq', 1, m.tx, m.ty, plan.hqHp);
      else if (m.c === 'S') this.raise('works', 2, m.tx, m.ty);
      else if (m.c === 'G') this.raise('gunpost', 1, m.tx, m.ty);
      else if (m.c === 'g') this.raise('gunpost', 0, m.tx, m.ty);
      else if (m.c === 'X') boss = { x: m.tx * TILE + 16, y: m.ty * TILE + 16 };
    }
    this.level = this.tideLevel();
    this.retide(true);
    const mid = { x: this.terrain.pw / 2, y: this.terrain.ph / 2 };
    for (const side of [0, 1] as const) {
      const hq = this.hq(side);
      if (!hq) continue;
      const a = Math.atan2(mid.y - hq.y, mid.x - hq.x);
      this.rally[side] = { x: hq.x + Math.cos(a) * 52, y: hq.y + Math.sin(a) * 52 };
      const start = side === 0 ? mission.start : plan.start;
      let k = 0;
      for (const kind of Object.keys(start) as Kind[]) {
        const n = Math.round((start[kind] ?? 0) * (side ? diff.army : 1));
        for (let i = 0; i < n; i++, k++) {
          const r = 46 + (k % 3) * 17;
          const b = a + ((k % 5) - 2) * 0.42;
          this.spawn(kind, side, hq.x + Math.cos(b) * r, hq.y + Math.sin(b) * r);
        }
      }
    }
    if (boss) {
      const d = this.spawn('dredger', 1, boss.x, boss.y);
      d.role = 'boss';
      const hq = this.hq(0)!;
      d.hd = d.aim = Math.atan2(hq.y - d.y, hq.x - d.x);
    }
  }

  // ---------------------------------------------------------- saving a battle

  freeze(): Frozen {
    const bare = ({ def: _, ...e }: Ent): FrozenEnt => e;
    return {
      grade: this.grade,
      perks: this.perks,
      units: this.units.map(bare),
      blds: this.blds.map(bare),
      salt: this.salt,
      queue: this.queue,
      rally: this.rally,
      time: this.time,
      clock: this.clock,
      phase: this.phase,
      tides: this.tides,
      score: this.score,
      stats: this.stats,
      explored: Array.from(this.explored).join(''),
      mines: this.mines,
      dykes: this.dykes,
      raised: this.raised,
      cds: this.cds,
      projs: this.projs,
      flares: this.flares,
      salvos: this.salvos,
      tick: this.tick,
      alarm: this.alarm,
      rng: this.rng.state,
      nextId: this.nextId,
      brain: this.brains[0].dump(),
    };
  }

  private thaw(s: Frozen) {
    this.raised = s.raised;
    for (const [x, y] of s.raised) this.terrain.raise(x, y, 1);
    this.dykes = s.dykes.map((d) => ({ ...d, n: 0 }));
    const wake = (f: FrozenEnt): Ent => {
      const e: Ent = { ...f, def: DEFS[f.kind], gv: -1 };
      this.byId.set(e.id, e);
      return e;
    };
    this.units = s.units.map(wake);
    this.blds = s.blds.map(wake);
    for (const b of this.blds) this.block(b.tx, b.ty, b.size, 1);
    this.salt = s.salt;
    this.queue = s.queue;
    this.rally = s.rally;
    this.time = s.time;
    this.clock = s.clock;
    this.phase = s.phase;
    this.tides = s.tides;
    this.score = s.score;
    this.stats = s.stats;
    this.mines = s.mines;
    this.cds = s.cds;
    this.projs = s.projs;
    this.flares = s.flares;
    this.salvos = s.salvos;
    this.tick = s.tick;
    this.alarm = s.alarm;
    this.rng.state = s.rng;
    this.nextId = s.nextId;
    for (let i = 0; i < this.explored.length; i++) this.explored[i] = s.explored[i] === '1' ? 1 : 0;
    this.level = this.tideLevel();
    this.retide(true);
  }

  // ---------------------------------------------------------------- lookups

  get(id: number): Ent | undefined {
    return id ? this.byId.get(id) : undefined;
  }

  hq(side: Side) {
    return this.blds.find((b) => b.kind === 'hq' && b.side === side);
  }

  crew(side: Side) {
    let n = 0;
    for (const u of this.units) if (u.side === side) n++;
    return n;
  }

  income(side: 0 | 1) {
    const works = this.blds.filter((b) => b.kind === 'works' && b.side === side).length;
    if (side === 0) return BASE_INCOME + works * WORKS_INCOME * (1 + this.perks.salt * 0.1);
    return this.plan.income + works * WORKS_INCOME * 0.65 * this.diff.income;
  }

  /** Can this side see and shoot the target? */
  sees(side: Side, e: Ent) {
    if (e.hidden) return false;
    return side !== 0 || this.vis[this.nav.tileAt(e.x, e.y)] === 1;
  }

  tide() {
    let i = 0;
    while (this.phase >= PHASES[i].end) i++;
    return { name: PHASES[i].name, eta: (PHASES[i].end - this.phase) * this.mission.period, level: (this.level - LOW) / (HIGH - LOW) };
  }

  /** Low water leaves the Dredger stuck with its belly showing. */
  stranded() {
    return this.level < LOW + (HIGH - LOW) * 0.45;
  }

  private tideLevel() {
    const p = this.phase;
    const k = p < 0.36 ? 0 : p < 0.53 ? smooth((p - 0.36) / 0.17) : p < 0.83 ? 1 : 1 - smooth((p - 0.83) / 0.17);
    return LOW + (HIGH - LOW) * k;
  }

  private retide(relink = false) {
    this.navLevel = this.level;
    this.nav.rebuild(this.level, relink);
  }

  private say(key: Key, tone: 'info' | 'good' | 'bad', kind?: Kind, n?: number) {
    this.events.push({ t: 'msg', key, tone, kind, n });
  }

  // --------------------------------------------------------------- creation

  private make(kind: Kind, side: Side, x: number, y: number): Ent {
    const def = DEFS[kind];
    const hp = def.hp * (def.building ? 1 : side === 1 ? this.diff.hp : 1 + this.perks.armor * 0.07);
    const e: Ent = {
      id: this.nextId++,
      kind,
      def,
      side,
      cls: def.boat ? Move.Boat : def.amph ? Move.Float : def.stilts ? Move.Stilt : Move.Ground,
      x,
      y,
      ox: x,
      oy: y,
      hd: Math.PI / 2,
      aim: Math.PI / 2,
      hp,
      max: hp,
      dead: false,
      order: { t: 'idle', x, y, id: 0, hub: -1 },
      plan: [],
      gx: x,
      gy: y,
      wx: x,
      wy: y,
      wt: 0,
      goal: -1,
      gk: -1,
      gv: -1,
      stuck: 0,
      tgt: 0,
      cool: this.rng.next(),
      scan: this.rng.next() * 0.3,
      lastFire: -99,
      lastHit: -99,
      digging: false,
      dig: 0,
      moving: false,
      gait: this.rng.next() * 6,
      wet: false,
      afloat: false,
      aground: false,
      mend: 0,
      reeds: false,
      high: false,
      hidden: false,
      xp: 0,
      rank: 0,
      role: '',
      goalId: 0,
      building: !!def.building,
      tx: 0,
      ty: 0,
      size: def.size ?? 0,
      build: 1,
      cap: 0,
      capBy: 2,
    };
    this.byId.set(e.id, e);
    return e;
  }

  private block(tx: number, ty: number, size: number, v: 0 | 1) {
    for (let y = ty; y < ty + size; y++) for (let x = tx; x < tx + size; x++) this.nav.blocked[y * this.nav.w + x] = v;
  }

  raise(kind: Kind, side: Side, tx: number, ty: number, hp?: number) {
    const size = DEFS[kind].size!;
    const b = this.make(kind, side, tx * TILE + size * 8, ty * TILE + size * 8);
    b.tx = tx;
    b.ty = ty;
    if (hp) b.hp = b.max = hp;
    this.block(tx, ty, size, 1);
    this.blds.push(b);
    return b;
  }

  spawn(kind: Kind, side: Side, x: number, y: number) {
    const def = DEFS[kind];
    const { nav } = this;
    if (def.boat) {
      const i = nav.harbour(x, y);
      if (i >= 0) {
        x = (i % nav.w) * TILE + 8;
        y = ((i / nav.w) | 0) * TILE + 8;
      }
    } else {
      const cls = def.amph ? Move.Float : Move.Ground;
      const hq = this.hq(side);
      const from = hq ? nav.tileAt(hq.x, hq.y + hq.size * 8 + 8) : nav.tileAt(x, y);
      if (!nav.passable(cls, x, y)) {
        const i = nav.nearest(cls, x, y, from);
        if (i >= 0) {
          x = (i % nav.w) * TILE + 8;
          y = ((i / nav.w) | 0) * TILE + 8;
        }
      }
    }
    const u = this.make(kind, side, x, y);
    this.units.push(u);
    return u;
  }

  // -------------------------------------------------------------- economy

  /** Queue a unit. Returns why not, or an empty string on success. */
  train(side: 0 | 1, kind: Kind): Key | '' {
    const q = this.queue[side];
    const def = DEFS[kind];
    if (q.length >= 6) return 'queueFull';
    if (this.crew(side) + q.length >= (side === 0 ? CREW_CAP : this.plan.cap)) return 'noBunks';
    if (this.salt[side] < def.cost) return 'noSalt';
    this.salt[side] -= def.cost;
    q.push({ kind, left: def.time, total: def.time });
    return '';
  }

  /** Take back the last queued unit of a kind for a full refund. */
  cancel(side: 0 | 1, kind: Kind) {
    const q = this.queue[side];
    for (let i = q.length - 1; i >= 0; i--) {
      if (q[i].kind !== kind) continue;
      q.splice(i, 1);
      this.salt[side] += DEFS[kind].cost;
      return true;
    }
    return false;
  }

  private produce(side: 0 | 1, dt: number) {
    const q = this.queue[side];
    if (!q.length) return;
    const homes = this.blds.filter((b) => b.kind === 'hq' && b.side === side);
    if (!homes.length) return;
    q[0].left -= dt * (1 + (homes.length - 1) * 0.6) * (side === 0 ? 1 / (1 - this.perks.yard * 0.1) : 1);
    if (q[0].left > 0) return;
    const { kind } = q.shift()!;
    const hq = homes.length > 1 ? this.rng.pick(homes) : homes[0];
    const r = side === 0 || homes.length === 1 ? this.rally[side] : { x: hq.x, y: hq.y + 52 };
    const a = Math.atan2(r.y - hq.y, r.x - hq.x);
    const u = this.spawn(kind, side, hq.x + Math.cos(a) * 34, hq.y + Math.sin(a) * 34);
    u.hd = u.aim = a;
    if (!u.def.boat) this.orderTo([u], r.x + this.rng.range(-20, 20), r.y + this.rng.range(-20, 20), 'move');
    if (side === 0) {
      this.stats.trained++;
      this.events.push({ t: 'ready', kind, x: u.x, y: u.y });
    }
  }

  // ------------------------------------------------------- building and powers

  private crewNear(x: number, y: number, tiles: number) {
    return this.units.some((u) => u.side === 0 && hyp(u.x - x, u.y - y) < tiles * TILE);
  }

  /** Why a gun post cannot go here, or an empty string if it can. */
  siteProblem(side: 0 | 1, tx: number, ty: number): Key | '' {
    const { w, h } = this.nav;
    if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) return 'offChart';
    const i = ty * w + tx;
    if (side === 0 && !this.explored[i]) return 'notScouted';
    if (this.nav.blocked[i] || this.terrain.tile[i] === Mat.Rock) return 'blocked';
    if (this.terrain.tileH[i] < SHORE_HIGH) return 'needDry';
    const x = tx * TILE + 8;
    const y = ty * TILE + 8;
    if (!this.blds.some((b) => b.side === side && b.kind !== 'gunpost' && hyp(b.x - x, b.y - y) < 7.5 * TILE)) return 'tooFar';
    if (this.units.some((u) => Math.abs(u.x - x) < 9 && Math.abs(u.y - y) < 9)) return 'crewThere';
    return '';
  }

  /** Why a tool cannot be used at a point, or an empty string if it can. */
  problem(tool: Tool, x: number, y: number): Key | '' {
    const { w, h, blocked } = this.nav;
    const { tile, tileH } = this.terrain;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) return 'offChart';
    if (tool === 'mend') return this.units.some((u) => u.side === 0 && u.hp < u.max - 1 && hyp(u.x - x, u.y - y) <= TOOLS.mend.r * TILE + u.def.r) ? '' : 'noneHurt';
    if (TOOLS[tool].power) return '';
    if (tool === 'gunpost') return this.siteProblem(0, tx, ty);
    const i = ty * w + tx;
    if (!this.explored[i]) return 'notScouted';
    if (tool === 'mine') {
      if (blocked[i] || tile[i] === Mat.Rock || this.mines.some((m) => hyp(m.x - x, m.y - y) < 14)) return 'blocked';
      if (tile[i] === Mat.Deep) return 'tooDeep';
      return this.crewNear(x, y, 5.5) || this.blds.some((b) => b.side === 0 && hyp(b.x - x, b.y - y) < 7.5 * TILE) ? '' : 'noCrew';
    }
    const bx = tx & ~1;
    const by = ty & ~1;
    if (bx < 2 || by < 2 || bx > w - 4 || by > h - 4) return 'offChart';
    if (this.dykes.some((d) => d.x === bx && d.y === by)) return 'blocked';
    let dry = 0;
    let deep = 0;
    for (const j of [by * w + bx, by * w + bx + 1, (by + 1) * w + bx, (by + 1) * w + bx + 1]) {
      if (blocked[j] || tile[j] === Mat.Rock) return 'blocked';
      if (tile[j] === Mat.Deep) deep++;
      else if (tileH[j] >= SHORE_HIGH) dry++;
    }
    if (dry === 4) return 'alreadyDry';
    if (deep > 1) return 'tooDeep';
    let shore = dry > 0 || this.dykes.some((d) => Math.abs(d.x - bx) + Math.abs(d.y - by) === 2);
    for (let k = 0; k < 2 && !shore; k++)
      for (const j of [(by + k) * w + bx - 1, (by + k) * w + bx + 2, (by - 1) * w + bx + k, (by + 2) * w + bx + k]) if (tile[j] !== Mat.Deep && tileH[j] >= SHORE_HIGH) shore = true;
    if (!shore) return 'noShore';
    return this.crewNear(bx * TILE + TILE, by * TILE + TILE, 5.5) ? '' : 'noCrew';
  }

  /** Use a tool for the player. Returns why not, or an empty string. */
  use(tool: Tool, x: number, y: number): Key | '' {
    const d = TOOLS[tool];
    if (d.power && this.cds[tool as Power] > 0) return 'notReady';
    const why = this.problem(tool, x, y);
    if (why) return why;
    if (this.salt[0] < d.cost) return 'noSalt';
    if (tool === 'gunpost') return this.place(0, Math.floor(x / TILE), Math.floor(y / TILE));
    this.salt[0] -= d.cost;
    if (tool === 'dyke') this.dykes.push({ x: Math.floor(x / TILE) & ~1, y: Math.floor(y / TILE) & ~1, t: 0, n: 0 });
    else if (tool === 'mine') this.mines.push({ x, y, side: 0, t: d.time });
    else {
      this.cds[tool] = d.time;
      this.events.push({ t: 'cast', power: tool, x, y });
      if (tool === 'flare') this.flares.push({ x, y, t: FLARE_TIME });
      else if (tool === 'salvo') this.salvos.push({ x, y, t: 1.5, n: 7, side: 0 });
      else
        for (const u of this.units) {
          if (u.side !== 0 || u.hp >= u.max || hyp(u.x - x, u.y - y) > d.r * TILE + u.def.r) continue;
          u.hp = Math.min(u.max, u.hp + u.max * 0.34);
          this.events.push({ t: 'heal', x: u.x, y: u.y, big: true });
        }
    }
    return '';
  }

  place(side: 0 | 1, tx: number, ty: number): Key | '' {
    const why = this.siteProblem(side, tx, ty);
    if (why) return why;
    const def = DEFS.gunpost;
    if (this.salt[side] < def.cost) return 'noSalt';
    this.salt[side] -= def.cost;
    const b = this.raise('gunpost', side, tx, ty);
    b.build = 0;
    b.hp = b.max * 0.2;
    this.retide(true);
    return '';
  }

  /** The enemy's guns at sea. They give the player time to move. */
  bombard(x: number, y: number) {
    this.salvos.push({ x, y, t: 2.8, n: 6, side: 1 });
    this.events.push({ t: 'warn', x, y });
    this.say('incoming', 'bad');
  }

  private stepTools(dt: number) {
    for (const k of ['flare', 'mend', 'salvo'] as const) this.cds[k] = Math.max(0, this.cds[k] - dt);
    if (this.flares.length) {
      for (const f of this.flares) f.t -= dt;
      this.flares = this.flares.filter((f) => f.t > 0);
    }
    if (this.dykes.length) {
      for (const d of this.dykes) {
        d.t += dt;
        const n = Math.min(DYKE_STEPS, Math.floor((d.t / TOOLS.dyke.time) * DYKE_STEPS));
        while (d.n < n) {
          d.n++;
          this.terrain.raise(d.x, d.y, 1 / (DYKE_STEPS - d.n + 1));
        }
        if (n < DYKE_STEPS) continue;
        this.raised.push([d.x, d.y]);
        this.events.push({ t: 'built', tool: 'dyke', x: d.x * TILE + TILE, y: d.y * TILE + TILE });
      }
      const left = this.dykes.filter((d) => d.n < DYKE_STEPS);
      if (left.length !== this.dykes.length) {
        this.dykes = left;
        this.retide(true);
      }
    }
    if (this.mines.length) {
      let blown = false;
      for (const m of this.mines) {
        m.t -= dt;
        if (m.t > 0) continue;
        if (!this.units.some((u) => u.side !== m.side && !u.def.amph && !u.def.boat && hyp(u.x - m.x, u.y - m.y) < u.def.r + 5)) continue;
        m.t = -99;
        blown = true;
        this.events.push({ t: 'hit', shot: 'mortar', x: m.x, y: m.y, water: this.waterAt(m.x, m.y) });
        this.burst(m.x, m.y, MINE, 1, m.side, null, 0);
      }
      if (blown) this.mines = this.mines.filter((m) => m.t > -90);
    }
    if (this.salvos.length) {
      for (const s of this.salvos) {
        s.t -= dt;
        while (s.t <= 0 && s.n > 0) {
          s.n--;
          s.t += 0.26;
          const a = this.rng.range(0, 6.28);
          const r = Math.sqrt(this.rng.next()) * TOOLS.salvo.r * TILE;
          const tx = s.x + Math.cos(a) * r;
          const ty = s.y + Math.sin(a) * r;
          this.projs.push({ shot: 'mortar', sx: tx + (s.side ? -210 : 210), sy: ty - 90, tx, ty, t: 0, T: 1.1, w: SHELL, side: s.side, from: 0, tgt: 0, mul: 1 });
        }
      }
      this.salvos = this.salvos.filter((s) => s.n > 0);
    }
  }

  // --------------------------------------------------------------- orders

  private give(u: Ent, t: OrderKind, x: number, y: number, id = 0, hub = -1) {
    u.order = { t, x, y, id, hub };
    u.tgt = 0;
    u.wt = 0;
    u.gk = -1;
    u.stuck = 0;
    u.digging = false;
    u.scan = 0;
  }

  /** Start an order now, or add it to the end of the unit's route. */
  private assign(u: Ent, o: Order, queue: boolean) {
    if (queue && u.order.t !== 'idle') {
      if (u.plan.length < 12) u.plan.push(o);
      return;
    }
    u.plan = [];
    this.give(u, o.t, o.x, o.y, o.id, o.hub);
  }

  /** Send a group to a point, giving each unit its own standing room. */
  orderTo(group: Ent[], x: number, y: number, t: 'move' | 'advance', queue = false) {
    const teams = new Map<string, Ent[]>();
    for (const u of group) {
      if (u.building) continue;
      const k = u.def.boat ? 'boat' : u.def.amph ? 'float' : 'ground';
      const list = teams.get(k);
      if (list) list.push(u);
      else teams.set(k, [u]);
    }
    for (const team of teams.values()) {
      const slots = this.slots(team, team[0].cls, x, y);
      const hub = slots.length ? this.nav.tileAt(slots[0].x, slots[0].y) : -1;
      const left = [...team];
      for (const s of slots) {
        let bi = 0;
        let bd = Infinity;
        for (let i = 0; i < left.length; i++) {
          const d = (left[i].x - s.x) ** 2 + (left[i].y - s.y) ** 2;
          if (d < bd) {
            bd = d;
            bi = i;
          }
        }
        const u = left.splice(bi, 1)[0];
        if (!u) break;
        this.assign(u, { t, x: s.x, y: s.y, id: 0, hub }, queue);
      }
      for (const u of left) this.assign(u, { t, x: slots[0]?.x ?? u.x, y: slots[0]?.y ?? u.y, id: 0, hub }, queue);
    }
  }

  private slots(team: Ent[], cls: Move, x: number, y: number) {
    const { nav } = this;
    const from = nav.tileAt(team[0].x, team[0].y);
    const near = nav.nearest(cls, x, y, from, cls === Move.Boat ? 40 : 24);
    if (near < 0) return [];
    if (near !== nav.tileAt(x, y) || !nav.fits(cls, x, y)) {
      x = (near % nav.w) * TILE + 8;
      y = ((near / nav.w) | 0) * TILE + 8;
    }
    const gap = Math.max(...team.map((u) => u.def.r)) * 2 + 1.5;
    const out = [{ x, y }];
    for (let ring = 1; out.length < team.length && ring < 9; ring++) {
      const n = ring * 6;
      for (let k = 0; k < n && out.length < team.length; k++) {
        const a = (k / n) * Math.PI * 2 + ring * 0.5;
        const sx = x + Math.cos(a) * ring * gap;
        const sy = y + Math.sin(a) * ring * gap;
        if (nav.fits(cls, sx, sy) && (cls === Move.Boat || nav.clear(cls, x, y, sx, sy, 9))) out.push({ x: sx, y: sy });
      }
    }
    return out;
  }

  orderAttack(group: Ent[], e: Ent, queue = false) {
    for (const u of group) if (!u.building && u.def.weapon) this.assign(u, { t: 'attack', x: e.x, y: e.y, id: e.id, hub: -1 }, queue);
  }

  orderCapture(group: Ent[], b: Ent, queue = false) {
    const foot = group.filter((u) => u.def.men);
    const rest = group.filter((u) => !u.def.men);
    foot.forEach((u, i) => {
      const a = Math.atan2(u.y - b.y, u.x - b.x) + (i - (foot.length - 1) / 2) * 0.5;
      const t = this.nav.nearest(u.cls, b.x + Math.cos(a) * 26, b.y + Math.sin(a) * 26, this.nav.tileAt(u.x, u.y));
      if (t < 0) return;
      this.assign(u, { t: 'capture', x: (t % this.nav.w) * TILE + 8, y: ((t / this.nav.w) | 0) * TILE + 8, id: b.id, hub: -1 }, queue);
    });
    if (rest.length) this.orderTo(rest, b.x, b.y + 34, 'advance', queue);
  }

  orderStop(group: Ent[]) {
    for (const u of group) this.halt(u);
  }

  orderDig(group: Ent[]) {
    for (const u of group) {
      if (u.building || u.def.boat) continue;
      this.halt(u);
      u.digging = true;
    }
  }

  /** Pull back to the closest friendly building, where crews are mended. */
  orderFallBack(group: Ent[]) {
    const byHome = new Map<Ent, Ent[]>();
    for (const u of group) {
      let best: Ent | null = null;
      let bd = Infinity;
      for (const b of this.blds) {
        if (b.side !== u.side || b.kind === 'gunpost') continue;
        const d = hyp(b.x - u.x, b.y - u.y);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      if (!best) continue;
      const list = byHome.get(best);
      if (list) list.push(u);
      else byHome.set(best, [u]);
    }
    for (const [b, list] of byHome) this.orderTo(list, b.x, b.y + b.size * 8 + 20, 'move');
  }

  private halt(u: Ent) {
    u.plan = [];
    this.finish(u);
  }

  /** The current order is done: take the next one, or stand here. */
  private finish(u: Ent) {
    const next = u.plan.shift();
    if (next) {
      this.give(u, next.t, next.x, next.y, next.id, next.hub);
      return;
    }
    this.give(u, 'idle', u.x, u.y);
    u.gx = u.x;
    u.gy = u.y;
  }

  // ----------------------------------------------------------- simulation

  step(dt: number) {
    this.tick++;
    this.time += dt;
    this.nav.begin();
    this.stepTide(dt);
    if (!this.over) {
      this.clock = this.time;
      this.salt[0] += this.income(0) * dt;
      this.salt[1] += this.income(1) * dt;
      this.produce(0, dt);
      this.produce(1, dt);
      for (const b of this.brains) b.step(dt);
    }
    this.stepTools(dt);
    for (const b of this.blds) this.stepBuilding(b, dt);
    for (const u of this.units) this.stepUnit(u, dt);
    this.separate();
    this.stepShots(dt);
    if (this.units.some((u) => u.dead)) this.units = this.units.filter((u) => !u.dead);
    if (this.blds.some((b) => b.dead)) {
      this.blds = this.blds.filter((b) => !b.dead);
      this.retide(true);
    }
    if (this.tick % 6 === 0) this.look();
    if (this.tick % 7 === 0) this.conceal();
    if (!this.over) this.judge();
  }

  private stepTide(dt: number) {
    const was = this.tide().name;
    this.phase += dt / this.mission.period;
    if (this.phase >= 1) this.phase -= 1;
    this.level = this.tideLevel();
    const now = this.tide().name;
    if (now !== was) {
      if (now === 'rising') {
        this.events.push({ t: 'tide', rising: true });
        this.say('tideIn', 'info');
      } else if (now === 'falling') {
        this.tides++;
        this.events.push({ t: 'tide', rising: false });
        const hq = this.hq(0);
        if (this.mission.goal === 'siege' && hq && !this.over) {
          this.say('tideHeld', 'good', undefined, this.tides);
          this.award(150 + this.tides * 50, hq.x, hq.y - 30);
        } else this.say('tideOut', 'info');
      } else if (now === 'low' && this.mission.goal === 'boss') this.say('dredgerStuck', 'good');
    }
    if (Math.abs(this.level - this.navLevel) > 9 || (now !== was && (now === 'low' || now === 'high'))) this.retide();
  }

  private stepBuilding(b: Ent, dt: number) {
    b.cool -= dt;
    if (b.kind === 'works') {
      const n = [0, 0];
      for (const u of this.units) if (u.def.men && !u.dead && hyp(u.x - b.x, u.y - b.y) < 36) n[u.side]++;
      const by = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : 2;
      if (by === 2 || by === b.side) {
        if (n[0] === 0 || n[1] === 0) b.cap = Math.max(0, b.cap - dt / 4);
      } else {
        if (b.capBy !== by) {
          b.capBy = by;
          b.cap = 0;
        }
        b.cap += (dt / 5.5) * Math.min(2, 0.6 + n[by] * 0.4);
        if (b.cap >= 1) this.take(b, by);
      }
      return;
    }
    if (b.build < 1) {
      b.build = Math.min(1, b.build + dt / b.def.time);
      b.hp = Math.min(b.max, b.hp + (b.max * 0.8 * dt) / b.def.time);
      if (b.build >= 1 && b.side === 0) this.events.push({ t: 'built', tool: 'gunpost', x: b.x, y: b.y });
      return;
    }
    if (!b.def.weapon) return;
    b.scan -= dt;
    const range = b.def.weapon.range * TILE;
    let t = this.get(b.tgt);
    if (!t || t.dead || !this.sees(b.side, t) || this.gap(b, t) > range) t = undefined;
    if (!t && b.scan <= 0) {
      b.scan = 0.3;
      t = this.acquire(b, range, range);
    }
    b.tgt = t?.id ?? 0;
    if (t) this.trainGun(b, t, dt);
  }

  private take(b: Ent, by: Side) {
    const was = b.side;
    b.side = by;
    b.cap = 0;
    this.events.push({ t: 'cap', side: by, x: b.x, y: b.y });
    if (by === 0) {
      this.stats.taken++;
      this.award(b.def.points, b.x, b.y);
      this.say('worksTaken', 'good');
    } else if (was === 0) this.say('worksLost', 'bad');
  }

  /** Distance between edges, ignoring the shooter's own size. */
  gap(a: Ent, b: Ent) {
    return hyp(a.x - b.x, a.y - b.y) - b.def.r;
  }

  private acquire(u: Ent, reach: number, range: number, threats = false): Ent | undefined {
    const w = u.def.weapon!;
    let best: Ent | undefined;
    let bs = 0;
    const consider = (e: Ent) => {
      if (e.side === u.side || e.side === 2 || e.dead || e.kind === 'works' || (threats && !e.def.weapon)) return;
      const d = this.gap(u, e);
      if (d > reach || (w.min && d < w.min * TILE - e.def.r) || !this.sees(u.side, e)) return;
      let s = (0.25 + w.vs[e.def.armor]) / (0.35 + Math.max(0, d) / range);
      if (d > range) s *= 0.5;
      if (e.building) s *= e.def.weapon ? 0.8 : 0.3;
      else if (e.hp < e.max * 0.4) s *= 1.25;
      if (s > bs) {
        bs = s;
        best = e;
      }
    };
    for (const e of this.units) consider(e);
    for (const e of this.blds) consider(e);
    return best;
  }

  /** The friend most in need of a hammer, or a bandage. */
  private patient(u: Ent, reach: number): Ent | undefined {
    let best: Ent | undefined;
    let bs = 0;
    const consider = (e: Ent) => {
      if (e.side !== u.side || e === u || e.dead || e.kind === 'works' || e.kind === 'dredger' || e.build < 1 || e.hp > e.max - 1) return;
      const d = this.gap(u, e);
      if (d > reach) return;
      const s = ((1.15 - e.hp / e.max) * (e.building ? 0.6 : 1)) / (1 + Math.max(0, d) / (4 * TILE));
      if (s > bs) {
        bs = s;
        best = e;
      }
    };
    for (const e of this.units) consider(e);
    for (const e of this.blds) consider(e);
    return best;
  }

  private stepUnit(u: Ent, dt: number) {
    if (u.dead) return;
    const def = u.def;
    const w = def.weapon!;
    u.ox = u.x;
    u.oy = u.y;
    const ti = this.nav.tileAt(u.x, u.y);
    const m = this.terrain.tile[ti];
    const flooded = this.nav.flooded[ti] === 1;
    u.aground = !!def.boat && !flooded;
    u.afloat = flooded && (!!def.amph || !!def.boat);
    u.wet = flooded && !def.amph && !def.stilts && !def.boat;
    u.reeds = m === Mat.Reeds && !!def.men;
    u.high = m === Mat.Dyke && !def.boat;
    const boots = u.side === 0 ? this.perks.boots : 0;
    // The Dredger needs water under it. At low tide it sinks into the mud.
    const pace = u.kind === 'dredger' ? (this.stranded() ? 0.06 : 1) : u.wet ? 0.42 + boots * 0.13 : u.high && !def.amph ? 1.15 : 1;
    u.cool -= dt;
    u.scan -= dt;
    const range = (w.range + (u.high ? 0.8 : 0)) * TILE;
    const o = u.order;

    if (def.mends && u.scan <= 0) u.mend = u.wet ? 0 : (this.patient(u, o.t === 'idle' && !u.digging ? 7 * TILE : REACH)?.id ?? 0);
    const patient = this.get(u.mend);
    const working = !!patient && !patient.dead && patient.hp < patient.max && this.gap(u, patient) <= REACH;

    let t = this.get(u.tgt);
    if (t && (t.dead || t.side === u.side || !this.sees(u.side, t))) t = undefined;
    if (o.t === 'attack') {
      const e = this.get(o.id);
      if (!e || e.dead || e.side === u.side) {
        this.finish(u);
        return;
      }
      if (this.sees(u.side, e)) {
        o.x = e.x;
        o.y = e.y;
        // Told to hit a building, crews still deal with whoever is shooting at them first.
        if (e.building && !e.def.weapon) {
          if (u.scan <= 0) {
            u.scan = 0.3;
            t = this.acquire(u, range * 1.1, range, true);
          }
          if (!t || t.dead || this.gap(u, t) > range * 1.15) t = e;
        } else t = e;
      } else t = undefined;
    } else if (u.scan <= 0) {
      u.scan = 0.24 + this.rng.next() * 0.14;
      const hunting = ((o.t === 'idle' && !u.digging) || o.t === 'advance') && !def.mends;
      const reach = hunting ? Math.max(range, def.sight * TILE) : range;
      if (!t || this.gap(u, t) > range || t.building) t = this.acquire(u, reach, range) ?? t;
      if (t && this.gap(u, t) > reach * 1.3) t = undefined;
    }
    u.tgt = t?.id ?? 0;

    const d = t ? this.gap(u, t) : Infinity;
    const canHit = !!t && d <= range && !(w.min && d < w.min * TILE - t.def.r);
    // Long guns, menders and boats hold their ground instead of giving chase.
    const chase = !!t && !canHit && !w.min && !def.mends && (!def.boat || d < range + 3 * TILE);
    const x0 = u.x;
    const y0 = u.y;
    let went = false;
    switch (o.t) {
      case 'move':
        went = true;
        if (this.walk(u, o.x, o.y, dt, pace, o.hub)) this.finish(u);
        break;
      case 'advance':
        if (chase) {
          went = true;
          this.walk(u, t!.x, t!.y, dt, pace);
        } else if (!working && (!canHit || def.mends)) {
          went = true;
          if (this.walk(u, o.x, o.y, dt, pace, o.hub)) this.finish(u);
        }
        break;
      case 'attack':
        if (!canHit) {
          went = true;
          const there = this.walk(u, o.x, o.y, dt, pace);
          if (there && !t) this.finish(u);
        }
        break;
      case 'capture': {
        const b = this.get(o.id);
        if (!b || b.side === u.side) {
          this.finish(u);
          break;
        }
        if (hyp(u.x - o.x, u.y - o.y) > 5) {
          went = true;
          if (this.walk(u, o.x, o.y, dt, pace) && hyp(u.x - b.x, u.y - b.y) > 34) this.finish(u);
        }
        break;
      }
      default:
        if (patient && !working && !u.digging && hyp(patient.x - u.gx, patient.y - u.gy) < 8 * TILE) {
          went = true;
          this.walk(u, patient.x, patient.y, dt, pace);
        } else if (chase && !u.digging && !def.boat && hyp(t!.x - u.gx, t!.y - u.gy) < (def.sight + 1.5) * TILE) {
          went = true;
          this.walk(u, t!.x, t!.y, dt, pace);
        } else if (!canHit && !working && hyp(u.x - u.gx, u.y - u.gy) > 15) {
          went = true;
          if (this.walk(u, u.gx, u.gy, dt, pace)) {
            u.gx = u.x;
            u.gy = u.y;
          }
        }
    }
    const moved = hyp(u.x - x0, u.y - y0);
    u.moving = went && moved > 0.05;
    if (u.moving) {
      u.gait += moved * (def.men ? 0.42 : 0.16);
      u.dig = 0;
    } else if (u.digging) u.dig = Math.min(1, u.dig + dt / 1.8);

    if (working && patient && !u.moving) {
      const rate = patient.def.men ? def.mends!.soft : def.mends!.hard;
      patient.hp = Math.min(patient.max, patient.hp + rate * (this.time - patient.lastHit < 1.5 ? 0.5 : 1) * dt);
      if (!t) u.hd = u.aim = Math.atan2(patient.y - u.y, patient.x - u.x);
      if ((this.tick + u.id) % 20 === 0) this.events.push({ t: 'heal', x: patient.x, y: patient.y, big: false });
    }

    if (t && canHit && (!u.moving || def.turret)) this.trainGun(u, t, dt);
    else if (def.turret) u.aim += clamp(angDiff(u.aim, u.hd), -4 * dt, 4 * dt);
    else if (!working) u.aim = u.hd;

    // Nobody carries spare plates big enough for the Dredger.
    if (u.hp < u.max && u.kind !== 'dredger' && this.time - u.lastHit > 4 && this.time - u.lastFire > 3 && this.nearHome(u)) {
      u.hp = Math.min(u.max, u.hp + u.max * 0.045 * (u.side === 0 ? 1 + this.perks.kitchen * 0.4 : 1) * dt);
    }
    if (u.kind === 'dredger') {
      for (const e of this.units) if (e.side !== u.side && !e.dead && hyp(e.x - u.x, e.y - u.y) < u.def.r + e.def.r - 2) this.hurt(e, 90 * dt, null, u);
      for (const e of this.blds) if (e.side === 0 && e.kind === 'gunpost' && hyp(e.x - u.x, e.y - u.y) < u.def.r + 14) this.hurt(e, 160 * dt, null, u);
    }
  }

  nearHome(u: Ent) {
    const r = (5 + (u.def.boat ? 3 : 0) + (u.side === 0 ? this.perks.kitchen : 0)) * TILE;
    return this.blds.some((b) => b.side === u.side && b.kind !== 'gunpost' && hyp(b.x - u.x, b.y - u.y) < r);
  }

  /** Turn the gun onto a target and fire when lined up. */
  private trainGun(u: Ent, t: Ent, dt: number) {
    const want = Math.atan2(t.y - u.y, t.x - u.x);
    let off: number;
    if (u.def.men) {
      u.hd = u.aim = want;
      off = 0;
    } else if (u.def.turret) {
      off = angDiff(u.aim, want);
      u.aim += clamp(off, -5.5 * dt, 5.5 * dt);
    } else {
      off = angDiff(u.hd, want);
      u.hd += clamp(off, -u.def.turn * dt, u.def.turn * dt);
      u.aim = u.hd;
    }
    if (u.cool > 0 || Math.abs(off) > 0.22) return;
    const w = u.def.weapon!;
    u.cool = w.reload * (0.9 + this.rng.next() * 0.2) * (u.rank > 1 ? 0.85 : 1);
    u.lastFire = this.time;
    u.hidden = false;
    const strength = u.def.men ? 0.45 + 0.55 * (u.hp / u.max) : 1;
    const mul = strength * (1 + u.rank * 0.12) * (u.side === 0 ? 1 + this.perks.guns * 0.07 : 1);
    this.events.push({ t: 'shot', shot: w.shot, kind: u.kind, x: u.x, y: u.y, tx: t.x, ty: t.y, ang: want, id: u.id });
    if (w.shot === 'bullet') {
      this.hurt(t, w.dmg * mul, w, u);
      return;
    }
    const wild = w.shot === 'mortar' ? 9 : 2;
    const tx = t.x + this.rng.range(-wild, wild);
    const ty = t.y + this.rng.range(-wild, wild);
    const T = Math.max(0.08, hyp(tx - u.x, ty - u.y) / w.speed!);
    this.projs.push({ shot: w.shot, sx: u.x, sy: u.y, tx, ty, t: 0, T, w, side: u.side, from: u.id, tgt: t.id, mul });
  }

  private stepShots(dt: number) {
    let done = false;
    for (const p of this.projs) {
      const e = this.get(p.tgt);
      if (p.shot !== 'mortar' && e && !e.dead) {
        p.tx = e.x;
        p.ty = e.y;
      }
      p.t += dt;
      if (p.t < p.T) continue;
      done = true;
      const by = this.get(p.from) ?? null;
      this.events.push({ t: 'hit', shot: p.shot, x: p.tx, y: p.ty, water: this.waterAt(p.tx, p.ty) });
      if (p.w.splash) this.burst(p.tx, p.ty, p.w, p.mul, p.side, by, p.tgt);
      else if (e && !e.dead) this.hurt(e, p.w.dmg * p.mul, p.w, by);
    }
    if (done) this.projs = this.projs.filter((p) => p.t < p.T);
  }

  /** Hurt everyone on the other side within a blast. */
  private burst(x: number, y: number, w: Weapon, mul: number, side: Side, by: Ent | null, tgt: number) {
    const r = w.splash! * TILE;
    for (const list of [this.units, this.blds])
      for (const v of list) {
        if (v.side === side || v.side === 2 || v.dead) continue;
        const d = Math.max(0, hyp(v.x - x, v.y - y) - v.def.r);
        if (d < r) this.hurt(v, w.dmg * mul * (v.id === tgt ? 1 : 1 - (d / r) * 0.6), w, by);
      }
  }

  waterAt(x: number, y: number) {
    const { pw, ph, elev } = this.terrain;
    const px = clamp(x | 0, 0, pw - 1);
    const py = clamp(y | 0, 0, ph - 1);
    return elev[py * pw + px] < this.level;
  }

  private hurt(e: Ent, amount: number, w: Weapon | null, by: Ent | null) {
    if (e.dead || e.kind === 'works') return;
    let k = w ? w.vs[e.def.armor] : 1;
    if (e.wet) k *= 1.3 - (e.side === 0 ? this.perks.boots * 0.1 : 0);
    if (e.aground) k *= 1.35;
    if (e.reeds) k *= 0.7;
    if (e.dig >= 1) k *= 0.6;
    if (e.kind === 'dredger' && this.stranded()) k *= 1.8;
    e.hp -= amount * k;
    e.lastHit = this.time;
    if (by && !by.dead && !e.building && e.order.t === 'idle' && !e.tgt) {
      if (this.sees(e.side, by)) e.tgt = by.id;
      if (e.side === 1 && e.role !== 'cap' && !e.def.mends && this.gap(e, by) > e.def.sight * TILE) this.orderTo([e], by.x, by.y, 'advance');
    }
    if (e.side === 0 && this.time - this.alarm > 9) {
      this.alarm = this.time;
      this.events.push({ t: 'under', x: e.x, y: e.y });
      if (e.kind === 'hq') this.say('hqHit', 'bad');
    }
    if (e.hp <= 0) this.kill(e, by);
  }

  private kill(e: Ent, by: Ent | null) {
    e.dead = true;
    e.hp = 0;
    this.byId.delete(e.id);
    this.events.push({ t: 'die', kind: e.kind, side: e.side, x: e.x, y: e.y, hd: e.hd, water: this.waterAt(e.x, e.y) });
    if (e.building) this.block(e.tx, e.ty, e.size, 0);
    if (e.side === 1) {
      this.stats.kills++;
      this.award(e.def.points, e.x, e.y);
      if (e.kind === 'hq') this.say('pumpDown', 'good');
    } else if (e.side === 0) {
      this.stats.lost++;
      if (e.kind !== 'hq') this.say('lost', 'bad', e.kind);
    }
    if (by && !by.dead && !by.building && by.kind !== 'dredger') {
      by.xp += e.def.points;
      const rank = by.xp >= 420 ? 2 : by.xp >= 150 ? 1 : 0;
      if (rank > by.rank) {
        const bonus = by.def.hp * 0.12;
        by.rank = rank;
        by.max += bonus;
        by.hp += bonus;
        if (by.side === 0) this.say(rank === 2 ? 'elite' : 'promoted', 'good', by.kind);
      }
    }
  }

  /** Points stop being worth as much once the target time has passed. */
  award(points: number, x: number, y: number) {
    if (this.over) return;
    const g = this.mission.goal;
    const late = this.time > this.mission.par && g !== 'hold' && g !== 'siege';
    const n = Math.round((late ? points * 0.5 : points) / 5) * 5;
    this.score += n;
    this.events.push({ t: 'score', n, x, y });
  }

  // -------------------------------------------------------------- movement

  private walk(u: Ent, x: number, y: number, dt: number, pace: number, hub = -1): boolean {
    if (u.aground) return false;
    const d = hyp(x - u.x, y - u.y);
    if (d < 3) return true;
    const nav = this.nav;
    const boat = u.cls === Move.Boat;
    u.wt -= dt;
    const here = nav.tileAt(u.x, u.y);
    if (u.wt <= 0 || hyp(u.wx - u.x, u.wy - u.y) < 5) {
      u.wt = 0.26 + this.rng.next() * 0.12;
      if (d < 88 && nav.clear(u.cls, u.x, u.y, x, y, u.wet ? 9 : 1.2)) {
        u.wx = x;
        u.wy = y;
      } else {
        const key = hub >= 0 && d > 104 && !boat ? hub : nav.tileAt(x, y);
        if (u.gk !== key || (boat && u.gv !== nav.version)) {
          u.goal = boat ? nav.reach(u.cls, x, y, here) : nav.open(u.cls, key) ? key : nav.nearest(u.cls, x, y, here);
          u.gk = key;
          u.gv = nav.version;
        }
        // Boats wait for the tide to open the way. Everyone else gives up.
        if (u.goal < 0) return !boat;
        const n = nav.next(u.cls, u.goal, u.x, u.y);
        if (n === LATER) {
          // Keep heading for the last waypoint until there is time to plan.
          u.wt = 0;
          if (hyp(u.wx - u.x, u.wy - u.y) < 5) return false;
        } else if (n >= 0) {
          u.wx = (n % nav.w) * TILE + 8;
          u.wy = ((n / nav.w) | 0) * TILE + 8;
        } else if (here === u.goal) {
          if (boat && here !== nav.tileAt(x, y)) return false;
          if (!nav.passable(u.cls, x, y)) return true;
          u.wx = x;
          u.wy = y;
        } else return !boat;
      }
    }
    const want = Math.atan2(u.wy - u.y, u.wx - u.x);
    const off = angDiff(u.hd, want);
    u.hd += clamp(off, -u.def.turn * dt, u.def.turn * dt);
    const a = Math.abs(off);
    const drive = u.def.men ? 1 : a < 0.5 ? 1 : a < 1.1 ? 0.45 : 0.05;
    const dir = u.def.men ? want : u.hd;
    const v = Math.min(u.def.speed * pace * drive, d / dt);
    const nx = u.x + Math.cos(dir) * v * dt;
    const ny = u.y + Math.sin(dir) * v * dt;
    const x0 = u.x;
    const y0 = u.y;
    const trapped = !nav.open(u.cls, here);
    if (trapped || nav.passable(u.cls, nx, ny)) {
      u.x = nx;
      u.y = ny;
    } else if (nav.passable(u.cls, nx, u.y)) u.x = nx;
    else if (nav.passable(u.cls, u.x, ny)) u.y = ny;
    else u.wt = 0;

    // Crowds: settle for close enough rather than shoving forever.
    if (hyp(u.x - x0, u.y - y0) < v * dt * 0.3 && drive > 0.1) u.stuck += dt;
    else u.stuck = Math.max(0, u.stuck - dt * 0.5);
    if (u.stuck > 1) {
      if (d < 44) return true;
      u.stuck = 0.4;
      const s = this.rng.next() < 0.5 ? 1 : -1;
      u.wx = u.x + Math.cos(want + s * 1.5) * 14;
      u.wy = u.y + Math.sin(want + s * 1.5) * 14;
      u.wt = 0.35;
    }
    return false;
  }

  private separate() {
    const us = this.units;
    for (let i = 0; i < us.length; i++) {
      const a = us[i];
      if (a.dead) continue;
      for (let j = i + 1; j < us.length; j++) {
        const b = us[j];
        const dx = b.x - a.x;
        const min = (a.def.r + b.def.r) * 0.95;
        if (dx > min || dx < -min || b.dead) continue;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.01;
        const ma = this.mass(a, b);
        const mb = this.mass(b, a);
        const push = Math.min(1.4, (min - d) * 0.5);
        const ux = d2 < 0.01 ? Math.cos(i) : dx / d;
        const uy = d2 < 0.01 ? Math.sin(i) : dy / d;
        this.shove(a, -ux * push * (mb / (ma + mb)), -uy * push * (mb / (ma + mb)));
        this.shove(b, ux * push * (ma / (ma + mb)), uy * push * (ma / (ma + mb)));
      }
    }
  }

  private mass(u: Ent, other: Ent) {
    let m = MASS[u.kind] ?? 1;
    if (u.digging) m *= 4;
    if (!u.moving && other.moving && u.side === other.side) m *= 0.4;
    return m;
  }

  private shove(u: Ent, dx: number, dy: number) {
    if (this.nav.passable(u.cls, u.x + dx, u.y + dy)) {
      u.x += dx;
      u.y += dy;
    }
  }

  // ------------------------------------------------------------ awareness

  private look() {
    const { w, h } = this.nav;
    this.vis.fill(0);
    const see = (e: { x: number; y: number }, r: number) => {
      const cx = Math.floor(e.x / TILE);
      const cy = Math.floor(e.y / TILE);
      const R = Math.ceil(r);
      const r2 = (r + 0.4) * (r + 0.4);
      for (let dy = -R; dy <= R; dy++) {
        const y = cy + dy;
        if (y < 0 || y >= h) continue;
        for (let dx = -R; dx <= R; dx++) {
          const x = cx + dx;
          if (x < 0 || x >= w || dx * dx + dy * dy > r2) continue;
          this.vis[y * w + x] = 1;
          this.explored[y * w + x] = 1;
        }
      }
    };
    const glass = this.perks.glass;
    for (const u of this.units) if (u.side === 0) see(u, u.def.sight + glass + (u.high ? 1.5 : 0));
    for (const b of this.blds) if (b.side === 0) see(b, b.def.sight + glass);
    for (const f of this.flares) see(f, TOOLS.flare.r);
    // Spotting any part of a building reveals all of it, roof and chimneys included.
    for (const b of this.blds) {
      if (b.side === 0) continue;
      let seen = false;
      for (let y = b.ty; y < b.ty + b.size; y++) for (let x = b.tx; x < b.tx + b.size; x++) if (this.vis[y * w + x]) seen = true;
      if (!seen) continue;
      for (let y = Math.max(0, b.ty - b.size); y <= Math.min(h - 1, b.ty + b.size); y++)
        for (let x = Math.max(0, b.tx - 1); x <= Math.min(w - 1, b.tx + b.size); x++) this.vis[y * w + x] = this.explored[y * w + x] = 1;
    }
  }

  private conceal() {
    for (const u of this.units) {
      if (!u.reeds || u.moving || this.time - u.lastFire < 3) {
        u.hidden = false;
        continue;
      }
      if (u.side === 1 && this.flares.some((f) => hyp(f.x - u.x, f.y - u.y) < TOOLS.flare.r * TILE)) {
        u.hidden = false;
        continue;
      }
      u.hidden = !this.units.some((e) => e.side !== u.side && hyp(e.x - u.x, e.y - u.y) < 3 * TILE);
    }
  }

  private judge() {
    const m = this.mission;
    let end: '' | 'won' | 'lost' = '';
    if (!this.hq(0)) end = 'lost';
    else if (m.goal === 'destroy') end = this.hq(1) ? '' : 'won';
    else if (m.goal === 'hold') end = this.tides >= m.tides! ? 'won' : '';
    else if (m.goal === 'boss') end = this.units.some((u) => u.kind === 'dredger') ? '' : 'won';
    if (!end) return;
    this.over = end;
    this.events.push({ t: 'end', won: end === 'won' });
  }

  /** Final tally once a mission is over. */
  tally() {
    const m = this.mission;
    const siege = m.goal === 'siege';
    const hq = this.hq(0);
    const round = (n: number) => Math.round(n / 5) * 5;
    const parts: { key: Key; n: number }[] = [{ key: 'pBattle', n: this.score }];
    if (!siege) {
      const crews = this.units.filter((u) => u.side === 0).reduce((s, u) => s + u.def.points * 0.5 * (u.hp / u.max), 0);
      if (m.goal !== 'hold') parts.push({ key: 'pTime', n: Math.max(0, Math.round(m.par - this.clock)) * 6 });
      parts.push({ key: 'pCrews', n: round(crews) }, { key: 'pHq', n: hq ? round((hq.hp / hq.max) * 400) : 0 });
    }
    const sum = parts.reduce((s, p) => s + p.n, 0);
    const total = Math.round((sum * m.mult * this.diff.score) / 10) * 10;
    // Rank compares pace and losses with a tidy, on-time win.
    const pace = m.goal === 'hold' ? 1 : clamp(1.5 - (this.clock / m.par) * 0.5, 0, 1.15);
    const kept = clamp(1 - this.stats.lost / Math.max(8, this.stats.trained + 8), 0, 1);
    const hold = hq ? hq.hp / hq.max : 0;
    const q = siege ? 0.5 + this.tides * 0.045 : pace * 0.45 + kept * 0.35 + hold * 0.2;
    const rank: 'S' | 'A' | 'B' | 'C' = q > 0.92 ? 'S' : q > 0.8 ? 'A' : q > 0.65 ? 'B' : 'C';
    return { parts, mult: m.mult, grade: this.grade, total, rank, tides: this.tides };
  }
}
