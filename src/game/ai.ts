import type { Key } from '../i18n';
import { DEFS, type Kind } from './defs';
import type { EnemyPlan } from './missions';
import type { Ent, Sim } from './sim';
import { TILE } from './terrain';
import { hyp } from './util';

export interface BrainState {
  t: number;
  next: number;
  wave: number;
  want: Kind | null;
  lastDefend: number;
  posted: number;
  guns: number;
  sent: [number, number][];
  avoid: [number, number][];
}

/** Never more of these than a commander can use. */
const LIMIT: Partial<Record<Kind, number>> = { sappers: 2, gunboat: 3, mortar: 4 };
/** In a siege, heavier machines join in after a number of landings. */
const DEBUT: Partial<Record<Kind, number>> = { harpoons: 1, skimmer: 2, crawler: 3, mortar: 6, strider: 9, gunboat: 7 };

/**
 * Runs one side: trains a mixed army, sends squads for saltworks, answers
 * raids, and launches growing attacks. Smarter plans wait for the tide.
 */
export class Commander {
  private sim: Sim;
  private side: 0 | 1;
  private plan: EnemyPlan;
  private t = 0;
  private next: number;
  private wave = 0;
  private want: Kind | null = null;
  private lastDefend = -99;
  /** When the next gun post and the next broadside may come. */
  private posted: number;
  private guns: number;
  /** Capture parties sent out, and saltworks to leave alone for a while. */
  private sent = new Map<number, number>();
  private avoid = new Map<number, number>();

  constructor(sim: Sim, side: 0 | 1, plan: EnemyPlan) {
    this.sim = sim;
    this.side = side;
    this.plan = plan;
    this.next = plan.first;
    this.posted = 25;
    this.guns = plan.first + 45;
  }

  dump(): BrainState {
    const { t, next, wave, want, lastDefend, posted, guns } = this;
    return { t, next, wave, want, lastDefend, posted, guns, sent: [...this.sent], avoid: [...this.avoid] };
  }
  load(s: BrainState) {
    this.t = s.t;
    this.next = s.next;
    this.wave = s.wave;
    this.want = s.want;
    this.lastDefend = s.lastDefend;
    this.posted = s.posted;
    this.guns = s.guns;
    this.sent = new Map(s.sent);
    this.avoid = new Map(s.avoid);
  }

  step(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    const { goal } = this.sim.mission;
    if (this.side === 1 && this.plan.salvo) this.shell();
    if ((goal === 'hold' || goal === 'siege') && this.side === 1) {
      this.land();
      this.press();
      return;
    }
    const mine = this.sim.units.filter((u) => u.side === this.side && u.role !== 'boss');
    this.fortify();
    this.train(mine);
    this.boss();
    this.defend(mine);
    this.gather(mine);
    this.attack(mine);
    this.press();
    this.regroup(mine);
    if (this.plan.smart === 2) this.mend(mine);
  }

  /** Bring stragglers home after a chase, so defence never turns into a drift. */
  private regroup(mine: Ent[]) {
    const { sim } = this;
    if (!sim.hq(this.side) || sim.time - this.lastDefend < 7) return;
    const r = sim.rally[this.side];
    const lost = mine.filter((u) => u.role === '' && !u.def.boat && u.order.t === 'idle' && !u.tgt && !u.mend && hyp(u.x - r.x, u.y - r.y) > 8 * TILE);
    if (lost.length) sim.orderTo(lost, r.x, r.y, 'advance');
  }

  private foes() {
    return this.sim.units.filter((u) => u.side === 1 - this.side);
  }

  /** The Dredger only ever walks at the player's station. */
  private boss() {
    const d = this.sim.units.find((u) => u.role === 'boss' && u.side === this.side);
    const hq = this.sim.hq(this.side === 1 ? 0 : 1);
    if (!d || !hq || d.order.t !== 'idle') return;
    if (this.sim.gap(d, hq) > 4 * TILE) this.sim.orderTo([d], hq.x, hq.y, 'move');
  }

  /** Guns at sea answer anyone who bunches up. */
  private shell() {
    const { sim, plan } = this;
    if (sim.time < this.guns) return;
    const foes = this.foes().filter((u) => !u.hidden && !u.def.amph);
    let best: Ent | null = null;
    let most = 4;
    for (const u of foes) {
      const n = foes.filter((v) => hyp(v.x - u.x, v.y - u.y) < 2.2 * TILE).length;
      if (n > most) {
        most = n;
        best = u;
      }
    }
    if (!best) return;
    this.guns = sim.time + plan.salvo!;
    sim.bombard(best.x, best.y);
  }

  /** Put guns around the pump house and the saltworks it holds. */
  private fortify() {
    const { sim, plan, side } = this;
    if (!plan.posts || sim.time < this.posted || sim.salt[side] < DEFS.gunpost.cost + 50) return;
    const own = sim.blds.filter((b) => b.side === side);
    if (own.filter((b) => b.kind === 'gunpost').length >= plan.posts) return;
    this.posted = sim.time + 24;
    const homes = own.filter((b) => b.kind !== 'gunpost');
    const foe = sim.hq(side === 1 ? 0 : 1);
    if (!homes.length || !foe) return;
    const b = sim.rng.pick(homes);
    const a = Math.atan2(foe.y - b.y, foe.x - b.x);
    for (let k = 0; k < 12; k++) {
      const r = b.size * 8 + sim.rng.range(24, 60);
      const q = a + sim.rng.range(-1.2, 1.2);
      if (!sim.place(side, Math.floor((b.x + Math.cos(q) * r) / TILE), Math.floor((b.y + Math.sin(q) * r) / TILE))) return;
    }
  }

  private weigh(kind: Kind) {
    const { sim, plan } = this;
    let w = plan.pool[kind] ?? 0;
    if (sim.mission.goal === 'siege' && this.wave < (DEBUT[kind] ?? 0)) return 0;
    const max = LIMIT[kind];
    if (max && sim.units.filter((u) => u.side === this.side && u.kind === kind).length >= max) return 0;
    if (plan.smart < 2) return w;
    let soft = 0.5;
    let hard = 0.5;
    for (const e of this.foes()) {
      if (e.def.armor === 'soft') soft++;
      else hard += e.kind === 'strider' ? 2 : 1;
    }
    const h = hard / (soft + hard);
    if (kind === 'harpoons') w *= 0.4 + h * 2;
    if (kind === 'rifles' || kind === 'mortar') w *= 1.6 - h;
    return w;
  }

  private pickKind(): Kind {
    const kinds = Object.keys(this.plan.pool) as Kind[];
    const ws = kinds.map((k) => this.weigh(k));
    let r = this.sim.rng.next() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < kinds.length; i++) if (ws[i] > 0 && (r -= ws[i]) <= 0) return kinds[i];
    return kinds[0];
  }

  private train(mine: Ent[]) {
    const { sim, side } = this;
    if (!sim.hq(side) || sim.queue[side].length > 1 || mine.length >= this.plan.cap) return;
    // Always keep someone who can take saltworks.
    if (!this.want) this.want = mine.filter((u) => u.def.men).length < 2 && this.plan.pool.rifles ? 'rifles' : this.pickKind();
    if (sim.salt[side] >= DEFS[this.want].cost && !sim.train(side, this.want)) this.want = null;
  }

  private defend(mine: Ent[]) {
    const { sim } = this;
    if (sim.time - this.lastDefend < 4) return;
    for (const b of sim.blds) {
      if (b.side !== this.side) continue;
      const near = this.foes().filter((e) => hyp(e.x - b.x, e.y - b.y) < (b.kind === 'hq' ? 9 : 6.5) * TILE);
      if (!near.length) continue;
      const team = mine.filter(
        (u) => (u.role === '' || (this.plan.smart > 0 && b.kind === 'hq' && hyp(u.x - b.x, u.y - b.y) < 16 * TILE)) && u.order.t !== 'attack',
      );
      const reach = b.kind === 'hq' ? 40 : 14 + this.plan.smart * 4;
      const go = team.filter((u) => hyp(u.x - b.x, u.y - b.y) < reach * TILE && (!u.tgt || u.order.t === 'move'));
      if (!go.length) continue;
      // Smart commanders do not feed a losing fight at an outpost.
      if (this.plan.smart > 0 && b.kind === 'works' && worth(go) < worth(near) * 0.6) continue;
      sim.orderTo(go, near[0].x, near[0].y, 'advance');
      this.lastDefend = sim.time;
      return;
    }
  }

  private gather(mine: Ent[]) {
    const { sim } = this;
    const hq = sim.hq(this.side);
    if (!hq) return;
    for (const u of mine) {
      if (u.role !== 'cap') continue;
      const b = sim.get(u.goalId);
      if (!b || b.side === this.side) u.role = '';
      else if (u.order.t === 'idle' && !u.tgt) sim.orderCapture([u], b);
    }
    // A party that never came back means the place is guarded.
    for (const [id, goal] of this.sent) {
      const u = sim.get(id);
      if (!u) this.avoid.set(goal, sim.time + 50);
      if (!u || u.role !== 'cap') this.sent.delete(id);
    }
    const open = sim.blds
      .filter((b) => b.kind === 'works' && b.side !== this.side)
      .map((b) => ({ b, d: hyp(b.x - hq.x, b.y - hq.y) }))
      .sort((p, q) => p.d - q.d);
    let parties = 0;
    for (const { b, d } of open) {
      if (mine.some((u) => u.role === 'cap' && u.goalId === b.id)) {
        parties++;
        continue;
      }
      if (parties > this.plan.smart) return;
      // Dim commanders leave the far saltworks alone until they attack.
      if (this.plan.smart === 0 && d > 15 * TILE) return;
      // Early on, leave the opponent's side of the map to the opponent.
      const other = sim.hq(this.side === 1 ? 0 : 1);
      if (sim.time < this.plan.first && other && hyp(b.x - other.x, b.y - other.y) < d) continue;
      if ((this.avoid.get(b.id) ?? 0) > sim.time) continue;
      const guards = this.foes().filter((e) => hyp(e.x - b.x, e.y - b.y) < 8 * TILE);
      if (this.plan.smart > 0 && sim.blds.some((g) => g.kind === 'gunpost' && g.side === 1 - this.side && hyp(g.x - b.x, g.y - b.y) < 7 * TILE)) continue;
      const foot = mine
        .filter((u) => u.def.men && !u.def.mends && u.role === '')
        .sort((p, q) => hyp(p.x - b.x, p.y - b.y) - hyp(q.x - b.x, q.y - b.y));
      const need = b.side === 2 ? 1 : 2;
      if (foot.length < need || guards.length > need) continue;
      const team = foot.slice(0, need);
      for (const u of team) {
        u.role = 'cap';
        u.goalId = b.id;
        this.sent.set(u.id, b.id);
      }
      sim.orderCapture(team, b);
      parties++;
    }
  }

  private attack(mine: Ent[]) {
    const { sim, plan } = this;
    if (sim.time < this.next) return;
    const ready = mine.filter((u) => u.role === '' && u.hp > u.max * 0.45);
    const size = Math.max(1, Math.min(plan.cap - 1, Math.floor(plan.size + plan.grow * this.wave)));
    if (ready.length < size) return;
    if (plan.smart > 0) {
      // Cross on the ebb, unless we have already waited a whole tide.
      const { name, eta } = sim.tide();
      const good = name === 'falling' || (name === 'low' && eta > sim.mission.period * 0.14);
      if (!good && sim.time < this.next + sim.mission.period * 0.8) return;
    }
    const target = this.target(ready[0]);
    if (!target) return;
    // Commit what the plan calls for and keep the rest at home.
    const team = ready.slice(0, size + (plan.smart === 2 ? 2 : 0));
    for (const u of team) {
      u.role = 'wave';
      u.goalId = target.id;
    }
    sim.orderTo(team, target.x, target.y + 8, 'advance');
    this.wave++;
    this.next = sim.time + plan.every;
  }

  private target(from: Ent): Ent | undefined {
    const { sim, plan } = this;
    const theirs = sim.blds.filter((b) => b.side === 1 - this.side && b.kind !== 'gunpost');
    if (!theirs.length) return undefined;
    const works = theirs.filter((b) => b.kind === 'works');
    // Raiders go for the purse, and rarely for the same place twice.
    if (plan.raid && works.length && sim.rng.next() < plan.raid) return sim.rng.pick(works);
    const near = [...theirs].sort((p, q) => hyp(p.x - from.x, p.y - from.y) - hyp(q.x - from.x, q.y - from.y));
    if (plan.smart === 0) return near[0];
    const hq = theirs.find((b) => b.kind === 'hq');
    return hq && sim.rng.next() < 0.35 + this.wave * 0.08 ? hq : near[0];
  }

  /** Keep committed attackers moving on to the next thing worth hitting. */
  private press() {
    const { sim } = this;
    const idle = new Map<number, Ent[]>();
    for (const u of sim.units) {
      if (u.side !== this.side || u.role !== 'wave' || u.order.t !== 'idle' || u.tgt || u.mend) continue;
      const list = idle.get(u.goalId);
      if (list) list.push(u);
      else idle.set(u.goalId, [u]);
    }
    for (const [id, list] of idle) {
      const b = sim.get(id);
      if (b && b.side === 1 - this.side) {
        const foot = list.filter((u) => u.def.men);
        if (b.kind === 'works' && foot.length) sim.orderCapture(foot, b);
        else if (b.kind !== 'works') sim.orderAttack(list, b);
        else if (!sim.units.some((u) => u.side === this.side && u.def.men && u.role === 'wave')) for (const u of list) u.role = '';
        continue;
      }
      const t = this.target(list[0]);
      if (!t) continue;
      for (const u of list) u.goalId = t.id;
      sim.orderTo(list, t.x, t.y + 8, 'advance');
    }
  }

  /** Pull badly hurt units out to be repaired. */
  private mend(mine: Ent[]) {
    for (const u of mine) {
      if (u.hp > u.max * 0.3 || u.order.t === 'move' || this.sim.nearHome(u)) continue;
      u.role = '';
      this.sim.orderFallBack([u]);
    }
  }

  /** Beach landings for missions where there is no enemy base. */
  private land() {
    const { sim, plan } = this;
    if (sim.time < this.next || !sim.landings.length) return;
    const siege = sim.mission.goal === 'siege';
    this.next = sim.time + Math.max(15, plan.every - (siege ? this.wave * 0.4 : 0));
    const room = 46 - sim.crew(1);
    const count = Math.min(room, Math.round(plan.size + plan.grow * this.wave));
    const k = siege ? Math.floor(sim.rng.next() * sim.landings.length) : this.wave % sim.landings.length;
    // Big landings in a siege come ashore in two places at once.
    const beaches = siege && count > 7 ? [sim.landings[k], sim.landings[(k + 1) % sim.landings.length]] : [sim.landings[k]];
    this.wave++;
    const hq = sim.hq(0);
    if (!hq || count < 1) return;
    const { name } = sim.tide();
    const flood = name === 'high' || name === 'rising';
    for (const at of beaches) {
      const n = Math.max(1, Math.round((count / beaches.length) * (flood ? 0.6 : 1)));
      const team: Ent[] = [];
      for (let i = 0; i < n; i++) {
        // Only things that float bother to land while the flats are under water.
        let kind = this.pickKind();
        if (flood && i > 0 && !DEFS[kind].amph && !DEFS[kind].boat) kind = plan.pool.skimmer && (!siege || this.wave > 2) ? 'skimmer' : kind;
        const u = sim.spawn(kind, 1, at.x + sim.rng.range(-26, 26), at.y + sim.rng.range(-26, 26));
        u.role = 'wave';
        u.goalId = hq.id;
        team.push(u);
      }
      sim.orderTo(team, hq.x, hq.y, 'advance');
      sim.events.push({ t: 'msg', key: compass(at.x - hq.x, at.y - hq.y), tone: 'bad' });
    }
  }
}

const worth = (list: Ent[]) => list.reduce((s, u) => s + u.def.points * (u.hp / u.max), 0);

function compass(dx: number, dy: number): Key {
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'landW' : 'landE') : dy < 0 ? 'landN' : 'landS';
}
