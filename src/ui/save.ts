import type { Lang } from '../i18n';
import { NO_PERKS, PERK_ORDER, perkCost, type Grade, type Perks } from '../game/defs';
import { MISSIONS } from '../game/missions';
import type { Frozen } from '../game/sim';
import { NEW_DUEL, type Duel } from '../game/skirmish';

export type Rank = 'S' | 'A' | 'B' | 'C';
export interface Best {
  score: number;
  rank: Rank;
  time: number;
  grade: Grade;
}
export interface Save {
  /** Best result per mission, by index. */
  best: Record<number, Best>;
  perks: Perks;
  grade: Grade;
  /** Last skirmish settings and records. */
  duel: Duel;
  battle: { score: number; name: string } | null;
  siege: { tides: number; score: number } | null;
  lang: Lang;
  sound: boolean;
  music: boolean;
}

/** What is being fought: a campaign mission or a one-off battle. */
export type Ref = { kind: 'mission'; index: number } | { kind: 'duel'; duel: Duel };
export interface Suspended {
  ref: Ref;
  state: Frozen;
}

const KEY = 'low-water-2';
const OLD = 'low-water-1';
const BATTLE = 'low-water-battle-2';
const BLANK: Save = { best: {}, perks: NO_PERKS, grade: 1, duel: NEW_DUEL, battle: null, siege: null, lang: 'ru', sound: true, music: true };

const read = (key: string): unknown => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const write = (key: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v, (_, n: unknown) => (typeof n === 'number' && !Number.isInteger(n) ? Math.round(n * 1e4) / 1e4 : n)));
  } catch {
    // Private browsing or a locked-down frame: play on without saving.
  }
};

export function load(): Save {
  const now = read(KEY) as Partial<Save> | null;
  if (now) return { ...BLANK, ...now, perks: { ...NO_PERKS, ...now.perks } };
  // Carry over progress from the first version of the game.
  const old = read(OLD) as { best?: Record<number, Omit<Best, 'grade'>>; sound?: boolean; music?: boolean } | null;
  if (!old) return BLANK;
  const best = Object.fromEntries(Object.entries(old.best ?? {}).map(([i, b]) => [i, { ...b, grade: 1 as Grade }]));
  return { ...BLANK, best, sound: old.sound ?? true, music: old.music ?? true };
}
export const store = (s: Save) => write(KEY, s);

export function loadBattle(): Suspended | null {
  const s = read(BATTLE) as Suspended | null;
  return s?.state?.units && s.ref ? s : null;
}
export const storeBattle = (s: Suspended | null) => write(BATTLE, s);

export const total = (s: Save) => Object.values(s.best).reduce((n, b) => n + b.score, 0);
export const wins = (s: Save) => MISSIONS.filter((_, i) => s.best[i]).length;

/** Missions open one at a time. */
export const reached = (s: Save) => {
  let i = 0;
  while (i < MISSIONS.length - 1 && s.best[i]) i++;
  return i;
};

const WORTH: Record<Rank, number> = { S: 3, A: 2, B: 1, C: 1 };
export const medalsFor = (rank: Rank, grade: Grade) => WORTH[rank] + (grade === 2 ? 1 : 0);
export const medals = (s: Save) => Object.values(s.best).reduce((n, b) => n + medalsFor(b.rank, b.grade), 0);
export const spent = (p: Perks) => PERK_ORDER.reduce((n, k) => n + Array.from({ length: p[k] }, (_, i) => perkCost(i)).reduce((a, b) => a + b, 0), 0);
