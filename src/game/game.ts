import { t, tr, type Key } from '../i18n';
import { audio, type Sfx } from './audio';
import { CREW_CAP, DEFS, ROSTER, TOOLS, TOOL_ORDER, type Grade, type Kind, type Perks, type Power, type Tool } from './defs';
import { cursor, type CursorName } from './icons';
import type { Mission } from './missions';
import { INK, RAMP, WATER, mix32, u32 } from './palette';
import { Sim, type Ent, type Frozen, type TidePhase } from './sim';
import { clamp, hyp, lerp } from './util';
import { View, type Overlay } from './view';

const STEP = 1 / 30;
export const GROUPS = 3;
const SAVE_EVERY = 10;

export type InputKind = 'mouse' | 'touch' | 'keys';
export type Mode = 'normal' | 'advance' | 'box' | 'route' | Tool;
const asTool = (m: Mode): Tool | null => ((TOOL_ORDER as string[]).includes(m) ? (m as Tool) : null);

export interface Note {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

export interface Hud {
  score: number;
  salt: number;
  income: number;
  crew: number;
  cap: number;
  time: number;
  tide: { name: TidePhase; eta: number; level: number };
  /** Selected units by type, or one named thing. */
  sel: { kind: Kind; n: number; hp: number }[];
  detail: string;
  movable: number;
  jobs: Partial<Record<Kind, { n: number; k: number }>>;
  /** Share of the wait still left for each power, 0..1. */
  waits: Record<Power, number>;
  mode: Mode;
  notes: Note[];
  goal: string;
  goalBar: number;
  groups: number[];
  hint: string;
  over: '' | 'won' | 'lost';
  /** True once the closing shot has played out. */
  done: boolean;
  /** Orders can still be given while frozen. */
  frozen: boolean;
  speed: 1 | 2;
  input: InputKind;
}

export interface Setup {
  mission: Mission;
  grade: Grade;
  perks: Perks;
  state?: Frozen;
  calm: boolean;
  /** Show the first-mission hints. */
  tutorial: boolean;
}

interface Finger {
  x: number;
  y: number;
  sx: number;
  sy: number;
  moved: boolean;
}

/**
 * Ties the simulation to the screen and to the player's hands. Mouse, touch
 * and keyboard all end up in the same few commands: act, order, box.
 */
export class Game {
  readonly sim: Sim;
  readonly view: View;
  readonly mission: Mission;
  private tutorial: boolean;
  private canvas: HTMLCanvasElement;
  private host: HTMLElement;
  private mini: HTMLCanvasElement;
  private staff: HTMLCanvasElement;
  private miniImg: ImageData;
  private miniBuf: Uint32Array;
  scale = 3;
  private zoom = 0;
  private camX = 0;
  private camY = 0;
  private glide: { x: number; y: number } | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private hudIn = 0;
  private slowIn = 0;
  private saveIn = SAVE_EVERY;
  /** Battle time, and time as the player feels it. */
  private clock = 0;
  private now = 0;
  menu = false;
  private frozen = false;
  private speed: 1 | 2 = 1;
  private sel = new Set<number>();
  private groups: Set<number>[] = Array.from({ length: GROUPS }, () => new Set());
  private mode: Mode = 'normal';
  private overlay: Overlay = { sel: this.sel, box: null, cross: null, site: null, hover: 0, aiming: false };
  private notes: (Note & { until: number })[] = [];
  private noteId = 0;
  private endAt = 0;
  private pings: { x: number; y: number; t: number }[] = [];
  private alert: { x: number; y: number } | null = null;
  private hintStep = 0;
  private usedTool = false;

  private input: InputKind;
  private keys = new Set<string>();
  private keyRun = 0;
  private spaceAt: { x: number; y: number } | null = null;
  private mouse = { x: 0, y: 0, inside: false, cx: 0, cy: 0, at: -9 };
  private drag: { button: number; sx: number; sy: number; moved: boolean } | null = null;
  /** Last block laid while dragging out an embankment. */
  private laying = -1;
  private fingers = new Map<number, Finger>();
  private hold = 0;
  private boxing = false;
  private pinch = 0;
  private tap = { id: 0, at: -9 };
  private lastAll = -9;
  private lastGroup = { i: -1, at: -9 };

  private listeners = new Set<() => void>();
  private snapshot!: Hud;
  private cleanup: (() => void)[] = [];
  onMenuKey: () => void = () => {};
  onSave: () => void = () => {};

  constructor(els: { canvas: HTMLCanvasElement; host: HTMLElement; mini: HTMLCanvasElement; staff: HTMLCanvasElement }, setup: Setup) {
    this.canvas = els.canvas;
    this.host = els.host;
    this.mini = els.mini;
    this.staff = els.staff;
    this.mission = setup.mission;
    this.tutorial = setup.tutorial;
    this.sim = new Sim(setup.mission, { grade: setup.grade, perks: setup.perks, state: setup.state });
    this.view = new View(els.canvas);
    this.view.calm = setup.calm;
    this.view.open(this.sim.terrain);
    this.miniImg = new ImageData(this.mini.width, this.mini.height);
    this.miniBuf = new Uint32Array(this.miniImg.data.buffer);
    this.input = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
    this.fit();
    const hq = this.sim.hq(0)!;
    const lead = this.sim.rally[0];
    this.center((hq.x + lead.x) / 2, (hq.y + lead.y) / 2);
    this.bind();
    // A battle picked up again waits for the player to look around first.
    this.frozen = !!setup.state;
    this.refresh();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.hold);
    for (const f of this.cleanup) f();
    this.listeners.clear();
  }

  // ----------------------------------------------------------------- store

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };
  hud = () => this.snapshot;

  private refresh() {
    const { sim } = this;
    for (const id of this.sel) if (!sim.get(id)) this.sel.delete(id);
    for (const g of this.groups) for (const id of g) if (!sim.get(id)) g.delete(id);
    const picked = this.picked();
    const byKind = new Map<Kind, { n: number; hp: number }>();
    for (const e of picked) {
      const s = byKind.get(e.kind) ?? { n: 0, hp: 0 };
      s.n++;
      s.hp += e.hp / e.max;
      byKind.set(e.kind, s);
    }
    const jobs: Hud['jobs'] = {};
    sim.queue[0].forEach((j, i) => {
      const s = jobs[j.kind] ?? { n: 0, k: 0 };
      s.n++;
      if (i === 0) s.k = 1 - j.left / j.total;
      jobs[j.kind] = s;
    });
    const { goal, bar } = this.goalText();
    this.snapshot = {
      score: sim.score,
      salt: Math.floor(sim.salt[0]),
      income: sim.income(0),
      crew: sim.crew(0) + sim.queue[0].length,
      cap: CREW_CAP,
      time: sim.clock,
      tide: sim.tide(),
      sel: [...byKind].map(([kind, s]) => ({ kind, n: s.n, hp: s.hp / s.n })),
      detail: this.describe(picked),
      movable: picked.filter((e) => !e.building).length,
      jobs,
      waits: { flare: sim.cds.flare / TOOLS.flare.time, mend: sim.cds.mend / TOOLS.mend.time, salvo: sim.cds.salvo / TOOLS.salvo.time },
      mode: this.mode,
      notes: this.notes.map(({ id, text, tone }) => ({ id, text, tone })),
      goal,
      goalBar: bar,
      groups: this.groups.map((g) => g.size),
      hint: this.hint(),
      over: sim.over,
      done: !!this.endAt && this.clock > this.endAt,
      frozen: this.frozen,
      speed: this.speed,
      input: this.input,
    };
    for (const f of this.listeners) f();
  }

  private goalText() {
    const { sim, mission } = this;
    if (mission.goal === 'hold') return { goal: t('goalHold', Math.min(sim.tides, mission.tides!), mission.tides!), bar: -1 };
    if (mission.goal === 'siege') return { goal: t('goalSiege', sim.tides), bar: -1 };
    if (mission.goal === 'boss') {
      const d = sim.units.find((u) => u.kind === 'dredger');
      return { goal: t(sim.stranded() ? 'goalBossStuck' : 'goalBoss'), bar: d ? d.hp / d.max : 0 };
    }
    const left = sim.blds.filter((b) => b.kind === 'hq' && b.side === 1).length;
    const all = mission.map.join('').split('E').length - 1;
    return { goal: all > 1 ? t('goalBoth', all - left, all) : t('goalDestroy'), bar: -1 };
  }

  private describe(list: Ent[]) {
    if (!list.length) return '';
    if (list.length === 1 && list[0].building) return tr(list[0].def.blurb);
    if (list.some((u) => u.aground)) return t('stAground');
    const wet = list.filter((u) => u.wet).length;
    if (wet) return wet === list.length ? t('stWet') : t('stSomeWet', wet);
    if (list.every((u) => u.dig >= 1)) return t('stDug');
    if (list.every((u) => u.hidden)) return t('stHidden');
    if (list.every((u) => u.reeds)) return t('stReeds');
    if (list.every((u) => u.high)) return t('stHigh');
    if (list.every((u) => u.def.mends) && list.some((u) => u.mend)) return t('stMending');
    if (list.some((u) => u.hp < u.max) && list.every((u) => this.sim.nearHome(u))) return t('stHome');
    return list.length === 1 ? tr(list[0].def.blurb) : '';
  }

  note(text: string, tone: Note['tone']) {
    const last = this.notes[this.notes.length - 1];
    if (last?.text === text) {
      last.until = this.now + 4.5;
      return;
    }
    this.notes.push({ id: ++this.noteId, text, tone, until: this.now + 4.5 });
    if (this.notes.length > 4) this.notes.shift();
  }

  /** A few nudges in the first mission, worded for whatever is in hand. */
  private hint() {
    const { sim } = this;
    if (sim.over) return '';
    if (!this.tutorial) {
      const fresh = this.mission.fresh.some((k) => k in TOOLS);
      return fresh && !this.usedTool && sim.time < 40 ? t('tipTools') : '';
    }
    const by = (n: 1 | 2 | 3) => t(`h${n}${this.input}` as Key);
    const works = sim.blds.filter((b) => b.kind === 'works' && b.side === 0).length;
    if (this.hintStep === 0) {
      if (!this.picked().some((u) => !u.building) && works === 0) return by(1);
      this.hintStep = 1;
    }
    if (this.hintStep === 1) {
      if (works === 0) return by(2);
      this.hintStep = 2;
    }
    if (this.hintStep === 2) {
      if (sim.stats.trained < 2 && sim.crew(0) < 6) return by(3);
      this.hintStep = 3;
    }
    if (this.hintStep === 3) {
      if (sim.time < 200 && !sim.units.some((u) => u.side === 0 && u.y < 270)) {
        const { name } = sim.tide();
        return t(name === 'low' || name === 'falling' ? 'h4dry' : 'h4wet');
      }
      this.hintStep = 4;
    }
    return '';
  }

  // ------------------------------------------------------------------ loop

  /** Open or close the menu. Nothing moves and nothing listens behind it. */
  setMenu(open: boolean) {
    this.menu = open;
    this.keys.clear();
    this.drag = null;
    this.laying = -1;
    this.overlay.box = null;
    this.refresh();
  }

  /** Stop the battle but keep taking orders. */
  freeze(on = !this.frozen) {
    if (this.sim.over) return;
    this.frozen = on;
    audio.play('click');
    this.refresh();
  }
  faster() {
    this.speed = this.speed === 1 ? 2 : 1;
    audio.play('click');
    this.refresh();
  }

  private frame = (stamp: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (stamp - this.last) / 1000));
    this.last = stamp;
    const run = !this.menu && !this.frozen;
    if (!this.menu) this.now += dt;
    if (run) {
      this.clock += dt;
      this.acc += dt * this.speed;
      while (this.acc >= STEP) {
        this.acc -= STEP;
        this.sim.step(STEP);
        this.absorb();
      }
      this.saveIn -= dt;
      if (this.saveIn <= 0) {
        this.saveIn = SAVE_EVERY;
        if (!this.sim.over) this.onSave();
      }
    }
    this.moveCamera(dt);
    this.updateHands();
    this.view.draw(this.sim, this.camX, this.camY, this.acc / STEP, run ? dt * this.speed : 0, this.overlay, this.menu ? 0 : dt);
    this.hudIn -= dt;
    if (this.hudIn <= 0 && !this.menu) {
      this.hudIn = 0.12;
      this.notes = this.notes.filter((n) => n.until > this.now);
      this.refresh();
    }
    this.slowIn -= dt;
    if (this.slowIn <= 0) {
      this.slowIn = 0.1;
      this.drawMini();
      this.drawStaff();
    }
  };

  private absorb() {
    const { sim } = this;
    if (!sim.events.length) return;
    this.view.consume(sim.events, sim);
    for (const e of sim.events) {
      switch (e.t) {
        case 'shot': {
          const v = this.loud(e.x, e.y);
          audio.play(e.shot === 'bullet' ? (e.kind === 'skimmer' ? 'mg' : 'rifle') : e.shot === 'shell' ? 'cannon' : e.shot, v * 0.7);
          break;
        }
        case 'hit':
          audio.play(e.water ? 'splash' : 'boom', this.loud(e.x, e.y) * (e.shot === 'mortar' ? 0.9 : e.shot === 'harpoon' ? 0 : 0.35));
          break;
        case 'die':
          audio.play(e.kind === 'hq' || e.kind === 'dredger' ? 'bigboom' : 'boom', Math.max(e.kind === 'hq' ? 0.8 : 0, this.loud(e.x, e.y)));
          if ((e.kind === 'hq' || e.kind === 'dredger') && sim.over === '') this.glide = { x: e.x, y: e.y };
          break;
        case 'cap':
          audio.play(e.side === 0 ? 'taken' : 'lostworks', e.side === 0 || sim.explored[sim.nav.tileAt(e.x, e.y)] ? 0.8 : 0);
          this.ping(e.x, e.y);
          break;
        case 'ready':
          audio.play('ready', 0.7);
          this.note(t('ready', tr(DEFS[e.kind].name)), 'info');
          // Boats are launched out at sea, so show where.
          if (DEFS[e.kind].boat) this.ping(e.x, e.y);
          break;
        case 'built':
          if (e.tool === 'dyke') audio.play('gravel', Math.max(0.3, this.loud(e.x, e.y)));
          else {
            audio.play('ready', 0.7);
            this.note(t('ready', tr(DEFS.gunpost.name)), 'info');
          }
          break;
        case 'cast':
          audio.play(e.power === 'flare' ? 'flare' : e.power === 'mend' ? 'wrench' : 'ship', 0.9);
          break;
        case 'warn':
          audio.play('warn');
          this.ping(e.x, e.y);
          break;
        case 'under':
          audio.play('alarm', 0.6);
          this.ping(e.x, e.y);
          break;
        case 'tide':
          audio.play('horn', e.rising ? 0.9 : 0.6);
          break;
        case 'msg':
          this.note(e.kind ? t(e.key, tr(DEFS[e.kind].name)) : t(e.key, e.n ?? ''), e.tone);
          break;
        case 'end':
          this.endAt = this.clock + 3.2;
          this.speed = 1;
          audio.setMood('off');
          audio.play(e.won ? 'win' : 'lose');
          this.setMode('normal');
          this.sel.clear();
          this.overlay.cross = null;
          break;
      }
    }
    sim.events.length = 0;
  }

  private ping(x: number, y: number) {
    this.pings.push({ x, y, t: 0 });
    this.alert = { x, y };
  }

  private loud(x: number, y: number) {
    const { w, h } = this.view;
    if (this.sim.vis[this.sim.nav.tileAt(x, y)] !== 1) return 0;
    const d = Math.max(Math.abs(x - this.camX - w / 2) / (w / 2), Math.abs(y - this.camY - h / 2) / (h / 2));
    return d < 1 ? 1 - d * 0.25 : Math.max(0, 0.75 - (d - 1) * 0.6);
  }

  // ---------------------------------------------------------------- camera

  private fit() {
    const r = this.host.getBoundingClientRect();
    const cw = Math.max(80, r.width);
    const ch = Math.max(80, r.height);
    const base = clamp(Math.floor(Math.min(cw / 300, ch / 200)), 2, 4);
    const mx = this.camX + this.view.w / 2;
    const my = this.camY + this.view.h / 2;
    this.scale = clamp(base + this.zoom, 2, 6);
    this.zoom = this.scale - base;
    this.view.resize(Math.ceil(cw / this.scale), Math.ceil(ch / this.scale));
    this.canvas.style.width = `${this.view.w * this.scale}px`;
    this.canvas.style.height = `${this.view.h * this.scale}px`;
    this.center(mx, my);
  }

  zoomBy(n: number, atX?: number, atY?: number) {
    const x = atX ?? this.view.w / 2;
    const y = atY ?? this.view.h / 2;
    const wx = this.camX + x;
    const wy = this.camY + y;
    const fx = x / this.view.w;
    const fy = y / this.view.h;
    this.zoom += n;
    this.fit();
    this.camX = wx - fx * this.view.w;
    this.camY = wy - fy * this.view.h;
    this.clampCam();
  }

  private center(x: number, y: number) {
    this.camX = x - this.view.w / 2;
    this.camY = y - this.view.h / 2;
    this.clampCam();
  }

  private clampCam() {
    const { w, h } = this.view;
    const { pw, ph } = this.sim.terrain;
    const m = 20;
    this.camX = pw + m * 2 <= w ? (pw - w) / 2 : clamp(this.camX, -m, pw - w + m);
    this.camY = ph + m * 2 <= h ? (ph - h) / 2 : clamp(this.camY, -m, ph - h + m);
  }

  private moveCamera(dt: number) {
    const { w, h } = this.view;
    let dx = 0;
    let dy = 0;
    if (!this.menu) {
      const k = this.keys;
      if (k.has('ArrowLeft') || k.has('KeyA')) dx--;
      if (k.has('ArrowRight') || k.has('KeyD')) dx++;
      if (k.has('ArrowUp') || k.has('KeyW')) dy--;
      if (k.has('ArrowDown') || k.has('KeyS')) dy++;
    }
    const steering = dx !== 0 || dy !== 0;
    this.keyRun = steering ? Math.min(1, this.keyRun + dt * 1.6) : 0;
    if (steering) this.glide = null;
    const c = this.overlay.cross;
    if (c && this.input === 'keys') {
      const v = lerp(70, 300, this.keyRun) * dt * (dx && dy ? 0.75 : 1);
      c.x = clamp(c.x + dx * v, 6, this.sim.terrain.pw - 6);
      c.y = clamp(c.y + dy * v, 6, this.sim.terrain.ph - 6);
      if (steering) {
        // Scroll once the crosshair leaves the middle of the view.
        const mx = w * 0.42;
        const my = h * 0.42;
        this.camX = clamp(this.camX, c.x - w + mx, c.x - mx);
        this.camY = clamp(this.camY, c.y - h + my, c.y - my);
      }
    } else if (steering) {
      const v = lerp(160, 380, this.keyRun) * dt;
      this.camX += dx * v;
      this.camY += dy * v;
    }
    // Push the pointer against the edge of the window to scroll.
    const m = this.mouse;
    if (!this.menu && this.input === 'mouse' && m.inside && !this.drag && document.hasFocus()) {
      const v = 260 * dt;
      if (m.cx <= 2) this.camX -= v;
      else if (m.cx >= window.innerWidth - 3) this.camX += v;
      if (m.cy <= 2) this.camY -= v;
      else if (m.cy >= window.innerHeight - 3) this.camY += v;
    }
    if (this.glide) {
      const tx = this.glide.x - w / 2;
      const ty = this.glide.y - h / 2;
      const k = Math.min(1, dt * 7);
      this.camX += (tx - this.camX) * k;
      this.camY += (ty - this.camY) * k;
      if (hyp(tx - this.camX, ty - this.camY) < 2) this.glide = null;
    }
    this.clampCam();
  }

  // ------------------------------------------------------------- selection

  private picked(): Ent[] {
    const out: Ent[] = [];
    for (const id of this.sel) {
      const e = this.sim.get(id);
      if (e && e.side === 0) out.push(e);
    }
    return out;
  }
  private squad() {
    return this.picked().filter((e) => !e.building);
  }

  private select(list: Ent[], add = false) {
    if (!add) this.sel.clear();
    for (const e of list) this.sel.add(e.id);
    if (list.length) audio.play('pick');
    this.refresh();
  }

  clear() {
    this.sel.clear();
    this.setMode('normal');
  }

  private nearest(x: number, y: number, extra: number, ok: (e: Ent) => boolean): Ent | null {
    let best: Ent | null = null;
    let bd = Infinity;
    for (const e of this.sim.units) {
      if (!ok(e)) continue;
      const d = hyp(e.x - x, e.y - 5 - y) - e.def.r;
      if (d < extra && d < bd) {
        bd = d;
        best = e;
      }
    }
    if (best) return best;
    for (const e of this.sim.blds) {
      if (!ok(e)) continue;
      const r = e.size * 8 + extra * 0.4;
      if (Math.abs(e.x - x) < r && y < e.y + r && y > e.y - r - (e.kind === 'hq' ? 22 : 6)) return e;
    }
    return null;
  }

  private seen(e: Ent) {
    return e.side === 0 || (e.building ? this.sim.explored[this.sim.nav.tileAt(e.x, e.y)] === 1 : this.sim.sees(0, e));
  }

  /** What a press at this spot would do. */
  private read(x: number, y: number, extra: number) {
    const foe = this.nearest(x, y, extra, (e) => e.side === 1 && e.kind !== 'works' && this.seen(e));
    const own = this.nearest(x, y, this.squad().length ? extra * 0.6 : extra, (e) => e.side === 0 && !e.building);
    if (own && foe) return hyp(own.x - x, own.y - 5 - y) < hyp(foe.x - x, foe.y - 5 - y) ? { own } : { foe };
    if (foe) return { foe };
    if (own) return { own };
    const b = this.nearest(x, y, extra, (e) => e.building && (e.kind === 'works' || e.side === 0));
    if (b) return b.kind === 'works' && b.side !== 0 ? { works: b } : { home: b };
    return {};
  }

  /** The one-button action: select what is there, or send the squad to it. */
  private act(x: number, y: number, extra: number, add: boolean) {
    if (this.sim.over) return;
    if (asTool(this.mode)) {
      this.apply(x, y);
      return;
    }
    const at = this.read(x, y, extra);
    const squad = this.squad();
    if (this.mode === 'advance' && squad.length) {
      this.order(x, y, extra, true, add);
      if (!add) this.setMode('normal');
      return;
    }
    if (this.mode === 'route' && squad.length) {
      this.order(x, y, extra, false, true);
      return;
    }
    if (at.own) {
      const twice = this.tap.id === at.own.id && this.now - this.tap.at < 0.4;
      this.tap = { id: at.own.id, at: this.now };
      if (twice) this.sameKind(at.own.kind);
      else if (add && this.sel.has(at.own.id)) {
        this.sel.delete(at.own.id);
        this.refresh();
      } else this.select([at.own], add);
      return;
    }
    if (squad.length) {
      this.order(x, y, extra, false, add);
      return;
    }
    const base = this.picked().find((e) => e.kind === 'hq');
    if (at.home) {
      this.select([at.home]);
      return;
    }
    if (base) {
      this.sim.rally[0] = { x, y };
      this.view.markers.push({ x, y, t: 0, hostile: false });
      this.note(t('gatherHere'), 'info');
      audio.play('move');
      return;
    }
    if (this.sel.size) this.clear();
  }

  /** Send the selected squad: attack, capture, or go there. */
  private order(x: number, y: number, extra: number, advance: boolean, queue = false) {
    const squad = this.squad();
    if (!squad.length || this.sim.over) return;
    const at = this.read(x, y, extra);
    if (at.foe) {
      this.sim.orderAttack(squad, at.foe, queue);
      this.view.markers.push({ x: at.foe.x, y: at.foe.y - 4, t: 0, hostile: true });
      audio.play('attack');
    } else if (at.works) {
      this.sim.orderCapture(squad, at.works, queue);
      this.view.markers.push({ x: at.works.x, y: at.works.y, t: 0, hostile: false });
      audio.play('move');
      if (!squad.some((u) => u.def.men)) this.note(t('footOnly'), 'info');
    } else {
      const spot = at.home ? { x: at.home.x, y: at.home.y + at.home.size * 8 + 14 } : { x, y };
      this.sim.orderTo(squad, spot.x, spot.y, advance ? 'advance' : 'move', queue);
      this.view.markers.push({ x: spot.x, y: spot.y, t: 0, hostile: advance });
      audio.play(advance ? 'attack' : 'move');
    }
    this.refresh();
  }

  private boxSelect(x0: number, y0: number, x1: number, y1: number, add: boolean) {
    const [l, r] = x0 < x1 ? [x0, x1] : [x1, x0];
    const [top, b] = y0 < y1 ? [y0, y1] : [y1, y0];
    const hit = this.sim.units.filter((u) => u.side === 0 && u.x > l - 5 && u.x < r + 5 && u.y > top - 2 && u.y - 9 < b);
    if (hit.length || !add) this.select(hit, add);
  }

  private sameKind(kind: Kind) {
    const { w, h } = this.view;
    this.select(this.sim.units.filter((u) => u.side === 0 && u.kind === kind && u.x > this.camX - 8 && u.x < this.camX + w + 8 && u.y > this.camY - 8 && u.y < this.camY + h + 8));
  }

  // -------------------------------------------------------------- commands

  setMode(m: Mode) {
    this.mode = m;
    const tool = asTool(m);
    if (!tool) this.overlay.site = null;
    else if (this.input === 'touch') this.overlay.site = null;
    this.overlay.aiming = m === 'advance' || !!tool;
    this.refresh();
  }

  all() {
    const army = this.sim.units.filter((u) => u.side === 0);
    this.select(army);
    if (this.now - this.lastAll < 0.5 && army.length) this.lookAt(army);
    this.lastAll = this.now;
  }
  private lookAt(list: { x: number; y: number }[]) {
    const x = list.reduce((s, u) => s + u.x, 0) / list.length;
    const y = list.reduce((s, u) => s + u.y, 0) / list.length;
    this.glide = { x, y };
    if (this.overlay.cross) this.overlay.cross = { x, y };
  }
  /** Look at whatever last went wrong. */
  lastAlert() {
    if (this.alert) this.lookAt([this.alert]);
  }
  private needSquad() {
    if (this.squad().length) return true;
    this.deny(t('selectFirst'));
    return false;
  }
  advance() {
    if (!this.needSquad()) return;
    this.setMode(this.mode === 'advance' ? 'normal' : 'advance');
    audio.play('click');
  }
  route() {
    if (!this.needSquad()) return;
    this.setMode(this.mode === 'route' ? 'normal' : 'route');
    audio.play('click');
  }
  boxMode() {
    this.setMode(this.mode === 'box' ? 'normal' : 'box');
    audio.play('click');
  }
  dig() {
    if (!this.needSquad()) return;
    this.sim.orderDig(this.squad());
    audio.play('move');
  }
  fallBack() {
    if (!this.needSquad()) return;
    this.sim.orderFallBack(this.squad());
    audio.play('move');
  }
  stop() {
    if (!this.needSquad()) return;
    this.sim.orderStop(this.squad());
    audio.play('click');
  }
  home() {
    const hq = this.sim.hq(0);
    if (!hq) return;
    this.glide = { x: hq.x, y: hq.y };
    if (this.overlay.cross) this.overlay.cross = { x: hq.x, y: hq.y + 40 };
    audio.play('click');
  }
  /** Recall a numbered group, or store the current selection in it. */
  group(i: number, store: boolean) {
    const g = this.groups[i];
    if (store) {
      if (!this.needSquad()) return;
      g.clear();
      for (const u of this.squad()) g.add(u.id);
      this.note(t('groupSet', i + 1), 'info');
      audio.play('ready', 0.5);
      this.refresh();
      return;
    }
    const list = [...g].map((id) => this.sim.get(id)).filter((e): e is Ent => !!e);
    if (!list.length) return this.deny(t(this.input === 'touch' ? 'groupHintTouch' : 'groupHintKeys'));
    this.select(list);
    if (this.lastGroup.i === i && this.now - this.lastGroup.at < 0.5) this.lookAt(list);
    this.lastGroup = { i, at: this.now };
  }
  private cycle(dir: number) {
    const mine = this.sim.units.filter((u) => u.side === 0).sort((a, b) => ROSTER.indexOf(a.kind) - ROSTER.indexOf(b.kind) || a.id - b.id);
    if (!mine.length) return;
    const now = mine.findIndex((u) => this.sel.has(u.id));
    const u = mine[(now + dir + mine.length) % mine.length];
    this.select([u]);
    this.lookAt([u]);
  }

  private deny(text: string) {
    audio.play('deny');
    this.note(text, 'info');
    this.refresh();
  }

  train(kind: Kind) {
    if (this.sim.over || this.menu || !this.mission.roster.includes(kind)) return;
    const why = this.sim.train(0, kind);
    if (why) return this.deny(t(why));
    audio.play('click');
    this.refresh();
  }
  cancel(kind: Kind) {
    if (this.sim.cancel(0, kind)) {
      audio.play('deny', 0.6);
      this.note(t('cancelled', tr(DEFS[kind].name)), 'info');
      this.refresh();
    }
  }

  /** Pick up a tool, or put it down again. */
  tool(k: Tool) {
    if (this.sim.over || this.menu || !this.mission.tools.includes(k)) return;
    this.usedTool = true;
    if (this.mode === k) return this.setMode('normal');
    if (this.sim.salt[0] < TOOLS[k].cost) return this.deny(t('noSalt'));
    if (TOOLS[k].power && this.sim.cds[k as Power] > 0) return this.deny(t('notReady'));
    this.setMode(k);
    audio.play('click');
  }
  /** The yard's second tab has been opened, so the hint about it can go. */
  sawTools() {
    this.usedTool = true;
  }

  private apply(x: number, y: number, quiet = false) {
    const k = asTool(this.mode);
    if (!k) return;
    const why = this.sim.use(k, x, y);
    if (why) {
      if (!quiet) this.deny(t(why));
      return;
    }
    if (!TOOLS[k].power) audio.play(k === 'mine' ? 'arm' : 'move');
    // Building goes on until the salt runs out. Powers are spent at once.
    if (TOOLS[k].power || this.sim.salt[0] < TOOLS[k].cost) this.setMode('normal');
    else this.refresh();
  }

  // ----------------------------------------------------------------- input

  private on<K extends keyof WindowEventMap>(target: Window | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) {
    target.addEventListener(k, f as EventListener, o);
    this.cleanup.push(() => target.removeEventListener(k, f as EventListener, o));
  }

  private toMap(e: { clientX: number; clientY: number }) {
    const r = this.host.getBoundingClientRect();
    return { x: this.camX + (e.clientX - r.left) / this.scale, y: this.camY + (e.clientY - r.top) / this.scale };
  }

  private use(kind: InputKind) {
    if (this.input === kind) return;
    this.input = kind;
    if (kind === 'keys') this.overlay.cross = { x: this.camX + this.view.w / 2, y: this.camY + this.view.h / 2 };
    else this.overlay.cross = null;
    this.spaceAt = null;
    this.overlay.box = null;
  }

  private bind() {
    const ro = new ResizeObserver(() => this.fit());
    ro.observe(this.host);
    this.cleanup.push(() => ro.disconnect());
    const h = this.host;
    this.on(h, 'pointerdown', this.pointerDown);
    this.on(window, 'pointermove', this.pointerMove);
    this.on(window, 'pointerup', this.pointerUp);
    this.on(window, 'pointercancel', this.pointerCancel);
    this.on(h, 'contextmenu', (e) => e.preventDefault());
    this.on(h, 'wheel', this.wheel, { passive: false });
    this.on(window, 'keydown', this.keyDown);
    this.on(window, 'keyup', this.keyUp);
    this.on(window, 'blur', () => {
      this.keys.clear();
      this.mouse.inside = false;
    });
    const leave = () => (this.mouse.inside = false);
    document.documentElement.addEventListener('mouseleave', leave);
    this.cleanup.push(() => document.documentElement.removeEventListener('mouseleave', leave));
    const m = this.mini;
    let held = false;
    const go = (e: PointerEvent) => {
      const r = m.getBoundingClientRect();
      const { x, y } = this.fromMini(((e.clientX - r.left) / r.width) * m.width, ((e.clientY - r.top) / r.height) * m.height);
      if (e.button === 2 || e.buttons === 2) {
        this.order(x, y, 2, false, e.shiftKey);
        return;
      }
      this.glide = null;
      this.center(x, y);
    };
    this.on(m, 'pointerdown', (e) => {
      if (this.menu) return;
      held = e.button === 0;
      m.setPointerCapture(e.pointerId);
      go(e);
    });
    this.on(m, 'pointermove', (e) => held && !this.menu && go(e));
    this.on(m, 'pointerup', () => (held = false));
    this.on(m, 'contextmenu', (e) => e.preventDefault());
  }

  private block(x: number, y: number) {
    return (Math.floor(y / 32) << 8) + Math.floor(x / 32);
  }

  private pointerDown = (e: PointerEvent) => {
    if (this.menu) return;
    e.preventDefault();
    const p = this.toMap(e);
    if (e.pointerType === 'mouse') {
      this.use('mouse');
      this.drag = { button: e.button, sx: p.x, sy: p.y, moved: false };
      if (e.button === 0 && this.mode === 'dyke') {
        this.laying = this.block(p.x, p.y);
        this.apply(p.x, p.y);
      }
      return;
    }
    this.use('touch');
    this.glide = null;
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false });
    clearTimeout(this.hold);
    this.pinch = 0;
    if (this.fingers.size > 1) {
      this.boxing = false;
      this.overlay.box = null;
      for (const f of this.fingers.values()) f.moved = true;
      if (asTool(this.mode)) this.overlay.site = null;
      return;
    }
    if (asTool(this.mode)) this.aim(p.x, p.y);
    else if (this.mode === 'box') {
      this.boxing = true;
      this.overlay.box = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    } else {
      // Press and hold, then drag, to draw a box without the button.
      this.hold = window.setTimeout(() => {
        const f = [...this.fingers.values()][0];
        if (!f || f.moved || this.fingers.size !== 1) return;
        this.boxing = true;
        this.overlay.box = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
        navigator.vibrate?.(12);
      }, 330);
    }
  };

  private pointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      const m = this.mouse;
      const far = Math.abs(e.clientX - m.cx) + Math.abs(e.clientY - m.cy) > 2;
      m.cx = e.clientX;
      m.cy = e.clientY;
      m.inside = true;
      if (far) {
        m.at = this.now;
        if (this.input !== 'mouse' && !this.keys.size) this.use('mouse');
      }
      const p = this.toMap(e);
      m.x = p.x;
      m.y = p.y;
      const d = this.drag;
      if (!d || this.menu) return;
      if (this.laying >= 0) {
        const b = this.block(p.x, p.y);
        if (b !== this.laying) {
          this.laying = b;
          this.apply(p.x, p.y, true);
        }
        return;
      }
      if (!d.moved && hyp(p.x - d.sx, p.y - d.sy) * this.scale > 5) d.moved = true;
      if (!d.moved) return;
      if (d.button === 0 && !asTool(this.mode)) this.overlay.box = { x0: d.sx, y0: d.sy, x1: p.x, y1: p.y };
      else if (d.button !== 0) {
        this.camX += d.sx - p.x;
        this.camY += d.sy - p.y;
        this.glide = null;
        this.clampCam();
      }
      return;
    }
    const f = this.fingers.get(e.pointerId);
    if (!f || this.menu) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    if (!f.moved && hyp(e.clientX - f.sx, e.clientY - f.sy) > 9) f.moved = true;
    f.x = e.clientX;
    f.y = e.clientY;
    if (this.fingers.size === 1) {
      const p = this.toMap(e);
      if (this.boxing && this.overlay.box) {
        this.overlay.box.x1 = p.x;
        this.overlay.box.y1 = p.y;
      } else if (this.overlay.site) this.aim(p.x, p.y);
      else if (f.moved) {
        clearTimeout(this.hold);
        this.camX -= dx / this.scale;
        this.camY -= dy / this.scale;
        this.clampCam();
      }
      return;
    }
    // Two fingers: drag to scroll, pinch to zoom a whole step at a time.
    this.camX -= dx / this.scale / this.fingers.size;
    this.camY -= dy / this.scale / this.fingers.size;
    this.clampCam();
    const [a, b] = [...this.fingers.values()];
    const gap = hyp(a.x - b.x, a.y - b.y);
    if (!this.pinch) this.pinch = gap;
    const r = this.host.getBoundingClientRect();
    const mx = ((a.x + b.x) / 2 - r.left) / this.scale;
    const my = ((a.y + b.y) / 2 - r.top) / this.scale;
    if (gap > this.pinch * 1.32) {
      this.zoomBy(1, mx, my);
      this.pinch = gap;
    } else if (gap < this.pinch * 0.74) {
      this.zoomBy(-1, mx, my);
      this.pinch = gap;
    }
  };

  private pointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      const d = this.drag;
      this.drag = null;
      this.overlay.box = null;
      if (this.laying >= 0) {
        this.laying = -1;
        return;
      }
      if (!d || this.menu) return;
      const p = this.toMap(e);
      if (d.button === 0) {
        if (d.moved && !asTool(this.mode)) {
          this.boxSelect(d.sx, d.sy, p.x, p.y, e.shiftKey);
          if (this.mode !== 'normal') this.setMode('normal');
        } else this.act(p.x, p.y, 4, e.shiftKey);
      } else if (d.button === 2 && !d.moved) {
        if (this.mode !== 'normal') this.setMode('normal');
        else this.order(p.x, p.y, 4, false, e.shiftKey);
      }
      return;
    }
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    clearTimeout(this.hold);
    const box = this.overlay.box;
    if (this.boxing && box) {
      this.boxing = false;
      this.overlay.box = null;
      if (hyp(box.x1 - box.x0, box.y1 - box.y0) > 8) this.boxSelect(box.x0, box.y0, box.x1, box.y1, false);
      else if (this.mode === 'box') this.act(box.x0, box.y0, 9, false);
      if (this.mode === 'box') this.setMode('normal');
      return;
    }
    if (this.menu) return;
    const p = this.toMap(e);
    if (asTool(this.mode)) {
      const s = this.overlay.site;
      this.overlay.site = null;
      if (s) this.apply(s.x, s.y);
      return;
    }
    if (!f.moved) this.act(p.x, p.y, 20 / this.scale, false);
  };

  private pointerCancel = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId);
    clearTimeout(this.hold);
    this.boxing = false;
    this.drag = null;
    this.laying = -1;
    this.overlay.box = null;
  };

  private wheelSum = 0;
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.menu) return;
    // Trackpads send small steps: treat those as scrolling, not zooming.
    if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 45) {
      this.camX += e.deltaX / this.scale;
      this.camY += e.deltaY / this.scale;
      this.clampCam();
      return;
    }
    this.wheelSum += e.ctrlKey ? e.deltaY * 6 : e.deltaY * (e.deltaMode ? 40 : 1);
    if (Math.abs(this.wheelSum) < 90) return;
    const r = this.host.getBoundingClientRect();
    this.zoomBy(this.wheelSum > 0 ? -1 : 1, (e.clientX - r.left) / this.scale, (e.clientY - r.top) / this.scale);
    this.wheelSum = 0;
  };

  private keyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code;
    if (c === 'Escape' && (this.menu || (this.mode === 'normal' && !this.sel.size))) {
      if (e.repeat) return;
      e.preventDefault();
      this.onMenuKey();
      return;
    }
    if (this.menu || this.sim.over) return;
    const hands = () => {
      // Keys take over the crosshair only when the mouse has been left alone.
      if (this.input !== 'keys' && (this.input === 'touch' || this.now - this.mouse.at > 3)) this.use('keys');
    };
    if (/^Arrow|^Key[WASD]$/.test(c)) {
      e.preventDefault();
      hands();
      this.keys.add(c);
      return;
    }
    if (c === 'Space' || c === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (this.input !== 'keys') this.use('keys');
      const p = this.overlay.cross!;
      if (c === 'Enter') this.act(p.x, p.y, 10, e.shiftKey);
      else this.spaceAt = { ...p };
      return;
    }
    if (e.repeat) return;
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(c);
    if (n) {
      const kind = ROSTER[+n[1] - 1];
      if (kind) {
        e.preventDefault();
        hands();
        if (e.shiftKey) this.cancel(kind);
        else this.train(kind);
      }
      return;
    }
    const tool = TOOL_ORDER.find((k) => c === `Key${TOOLS[k].key}`);
    if (tool) {
      hands();
      this.tool(tool);
      return;
    }
    switch (c) {
      case 'Tab':
        e.preventDefault();
        hands();
        this.cycle(e.shiftKey ? -1 : 1);
        break;
      case 'Escape':
        if (this.mode !== 'normal') this.setMode('normal');
        else this.clear();
        break;
      case 'KeyP':
        this.freeze();
        break;
      case 'KeyV':
        this.faster();
        break;
      case 'KeyQ':
        hands();
        this.all();
        break;
      case 'KeyE':
        this.advance();
        break;
      case 'KeyU':
        this.route();
        break;
      case 'KeyF':
        this.dig();
        break;
      case 'KeyR':
        this.fallBack();
        break;
      case 'KeyG':
        this.stop();
        break;
      case 'KeyT': {
        const u = this.squad()[0];
        if (u) this.sameKind(u.kind);
        break;
      }
      case 'KeyH':
        hands();
        this.home();
        break;
      case 'Backspace':
        e.preventDefault();
        this.lastAlert();
        break;
      case 'KeyZ':
      case 'KeyX':
      case 'KeyC':
        hands();
        this.group(c === 'KeyZ' ? 0 : c === 'KeyX' ? 1 : 2, e.shiftKey);
        break;
      case 'Equal':
      case 'NumpadAdd':
        this.zoomBy(1);
        break;
      case 'Minus':
      case 'NumpadSubtract':
        this.zoomBy(-1);
        break;
    }
  };

  private keyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code !== 'Space' || !this.spaceAt) return;
    const s = this.spaceAt;
    const p = this.overlay.cross;
    this.spaceAt = null;
    this.overlay.box = null;
    if (!p || this.menu) return;
    if (hyp(p.x - s.x, p.y - s.y) > 10 && !asTool(this.mode)) this.boxSelect(s.x, s.y, p.x, p.y, e.shiftKey);
    else this.act(p.x, p.y, 10, e.shiftKey);
  };

  private aim(x: number, y: number) {
    const tool = asTool(this.mode);
    if (tool) this.overlay.site = { tool, x, y, ok: !this.sim.problem(tool, x, y) };
  }

  /** Per-frame bookkeeping for hover, cursors and held keys. */
  private updateHands() {
    const o = this.overlay;
    const tool = asTool(this.mode);
    const p = this.input === 'mouse' ? (this.mouse.inside ? this.mouse : null) : this.input === 'keys' ? o.cross : null;
    if (this.input === 'mouse' && this.mouse.inside) {
      const q = this.toMap({ clientX: this.mouse.cx, clientY: this.mouse.cy });
      this.mouse.x = q.x;
      this.mouse.y = q.y;
    }
    if (this.sim.over) {
      o.hover = 0;
      return;
    }
    if (this.spaceAt && o.cross && hyp(o.cross.x - this.spaceAt.x, o.cross.y - this.spaceAt.y) > 6 && !tool) o.box = { x0: this.spaceAt.x, y0: this.spaceAt.y, x1: o.cross.x, y1: o.cross.y };
    if (tool && p) this.aim(p.x, p.y);
    if (!p) {
      o.hover = 0;
      return;
    }
    const at = this.read(p.x, p.y, this.input === 'keys' ? 10 : 4);
    const squad = this.squad();
    const hot = at.own ?? at.foe ?? at.works ?? (squad.length ? undefined : at.home);
    o.hover = tool ? 0 : (hot?.id ?? 0);
    if (this.input !== 'mouse') return;
    let name: CursorName = 'point';
    if (tool) name = !o.site?.ok ? 'no' : TOOLS[tool].power ? 'aim' : 'point';
    else if (this.mode === 'advance') name = 'hit';
    else if (at.own) name = 'pick';
    else if (squad.length) name = at.foe ? 'hit' : at.works ? 'take' : 'go';
    else if (at.home) name = 'pick';
    const css = cursor(name);
    if (this.host.style.cursor !== css) this.host.style.cursor = css;
  }

  // ----------------------------------------------------------- instruments

  private miniFit() {
    const { pw, ph } = this.sim.terrain;
    const k = Math.max(pw / this.mini.width, ph / this.mini.height);
    return { k, ox: (this.mini.width - pw / k) / 2, oy: (this.mini.height - ph / k) / 2 };
  }
  private fromMini(x: number, y: number) {
    const { k, ox, oy } = this.miniFit();
    return { x: (x - ox) * k, y: (y - oy) * k };
  }

  private drawMini() {
    const { sim, miniBuf, mini } = this;
    const g = mini.getContext('2d')!;
    const land = sim.terrain;
    const { k, ox, oy } = this.miniFit();
    const W = mini.width;
    const H = mini.height;
    const sea = [u32(WATER[1]), u32(WATER[3]), u32(WATER[4])];
    const dark = u32('#1a1a2e');
    const fog = u32('#2f4250');
    const paper = mix32(land.chart[0], fog);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const mx = Math.floor((x + 0.5 - ox) * k);
        const my = Math.floor((y + 0.5 - oy) * k);
        const o = y * W + x;
        if (mx < 0 || my < 0 || mx >= land.pw || my >= land.ph) {
          miniBuf[o] = paper;
          continue;
        }
        const i = my * land.pw + mx;
        const ti = (my >> 4) * land.w + (mx >> 4);
        if (!sim.explored[ti]) {
          miniBuf[o] = mix32(land.chart[i], fog);
          continue;
        }
        const d = sim.level - land.elev[i];
        const c = d > 0 ? (d > 60 ? sea[0] : d > 22 ? sea[1] : sea[2]) : land.ground[i];
        miniBuf[o] = sim.vis[ti] ? c : mix32(c, dark);
      }
    g.putImageData(this.miniImg, 0, 0);
    const dot = (x: number, y: number, s: number, col: string, edge = false) => {
      const px = Math.round(x / k + ox - s / 2);
      const py = Math.round(y / k + oy - s / 2);
      if (edge) {
        g.fillStyle = INK;
        g.fillRect(px - 1, py - 1, s + 2, s + 2);
      }
      g.fillStyle = col;
      g.fillRect(px, py, s, s);
    };
    const flag = ['player', 'enemy', 'neutral'] as const;
    for (const b of sim.blds) {
      if (b.kind === 'gunpost' && !this.seen(b)) continue;
      dot(b.x, b.y, b.kind === 'hq' ? 4 : b.kind === 'works' ? 3 : 2, b.side === 2 ? '#ffffff' : RAMP[flag[b.side]][b.side ? 2 : 3], b.kind !== 'gunpost');
    }
    for (const u of sim.units) {
      if (u.side === 1 && u.kind !== 'dredger' && !sim.sees(0, u)) continue;
      dot(u.x, u.y, u.kind === 'dredger' ? 5 : 2, u.side ? RAMP.enemy[3] : this.sel.has(u.id) ? '#ffffff' : RAMP.player[3], u.kind === 'dredger');
    }
    for (const p of this.pings) {
      p.t += 0.1;
      const r = Math.round(10 * (1 - ((p.t * 1.4) % 1)) + 2);
      g.strokeStyle = RAMP.enemy[3];
      g.lineWidth = 1;
      g.strokeRect(Math.round(p.x / k + ox) - r + 0.5, Math.round(p.y / k + oy) - r + 0.5, r * 2, r * 2);
    }
    this.pings = this.pings.filter((p) => p.t < 2);
    g.strokeStyle = '#f6efcf';
    g.lineWidth = 1;
    g.strokeRect(Math.round(this.camX / k + ox) + 0.5, Math.round(this.camY / k + oy) + 0.5, Math.round(this.view.w / k) - 1, Math.round(this.view.h / k) - 1);
  }

  /** The tide staff: a painted gauge board with the sea climbing it. */
  private drawStaff() {
    const c = this.staff;
    const g = c.getContext('2d')!;
    const { width: W, height: H } = c;
    const { level, name } = this.sim.tide();
    g.fillStyle = INK;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#eee4c6';
    g.fillRect(1, 1, W - 2, H - 2);
    const unit = (H - 4) / 5;
    for (let i = 0; i < 5; i++) {
      const y = Math.round(2 + i * unit);
      const col = i % 2 ? INK : '#b8303f';
      g.fillStyle = col;
      // The E-shaped blocks printed on real tide gauges.
      g.fillRect(2, y, 3, Math.round(unit) - 1);
      for (let k = 0; k < 3; k++) g.fillRect(5, y + Math.round((k * (unit - 3)) / 2.4), 4, 2);
      g.fillRect(W - 5, y + 1, 2, 1);
      g.fillRect(W - 5, y + Math.round(unit / 2), 2, 1);
    }
    const top = Math.round(lerp(H - 10, 8, level));
    g.globalAlpha = 0.72;
    g.fillStyle = WATER[2];
    g.fillRect(1, top, W - 2, H - 1 - top);
    g.globalAlpha = 1;
    const wob = Math.floor(this.clock * 3);
    for (let x = 1; x < W - 1; x++) {
      const up = (x + wob) % 6 < 3 ? 0 : 1;
      g.fillStyle = WATER[7];
      g.fillRect(x, top + up, 1, 1);
      g.fillStyle = WATER[4];
      g.fillRect(x, top + up + 1, 1, 1);
    }
    if (name === 'rising' || name === 'falling') {
      const s = name === 'rising' ? -1 : 1;
      const y = Math.round(top + s * (9 + (wob % 3)));
      g.fillStyle = name === 'rising' ? WATER[2] : '#f6efcf';
      for (let i = 0; i < 4; i++) g.fillRect(Math.round(W / 2) - i - 1, y - s * i, i * 2 + 1, 1);
    }
  }

  playSfx(s: Sfx) {
    audio.play(s);
  }
}
