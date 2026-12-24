import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { audio } from '../game/audio';
import { DEFS, ROSTER, TOOLS, type Grade, type Kind, type Perks, type Power, type Tool } from '../game/defs';
import { GROUPS, Game, type Hud } from '../game/game';
import type { IconName } from '../game/icons';
import { MISSIONS } from '../game/missions';
import type { TidePhase } from '../game/sim';
import { clock } from '../game/util';
import { crewsWord, num, t, tr, type Key } from '../i18n';
import { cn } from '../utils/cn';
import { Art, Icon, Press, about } from './bits';
import { Debrief, type Tally } from './Debrief';
import { Pause } from './Pause';
import { missionOf } from './refs';
import type { Ref, Save, Suspended } from './save';

interface Props {
  battle: { ref: Ref; grade: Grade; perks: Perks; saved?: Suspended };
  calm: boolean;
  save: Save;
  /** Record a result. Returns the medals it added. */
  onResult: (t: Tally, won: boolean) => number;
  onSuspend: (s: Suspended | null) => void;
  onLeave: () => void;
  onNext: () => void;
  onRestart: () => void;
  onHelp: () => void;
  onToggle: (k: 'sound' | 'music') => void;
  helpOpen: boolean;
}

export function Battle(p: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const staff = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [menu, setMenu] = useState(false);
  const { battle, calm, onSuspend } = p;
  const mission = useMemo(() => missionOf(battle.ref), [battle.ref]);

  useEffect(() => {
    let g: Game | null = null;
    // Let the loading line paint before the map is built.
    const id = setTimeout(() => {
      const made = new Game(
        { canvas: canvas.current!, host: host.current!, mini: mini.current!, staff: staff.current! },
        { mission, grade: battle.grade, perks: battle.perks, state: battle.saved?.state, calm, tutorial: battle.ref.kind === 'mission' && battle.ref.index === 0 },
      );
      g = made;
      made.onSave = () => onSuspend({ ref: battle.ref, state: made.sim.freeze() });
      if (import.meta.env.DEV) Object.assign(window, { __lw: g });
      audio.setMood('battle');
      setGame(g);
    }, 40);
    return () => {
      clearTimeout(id);
      g?.destroy();
      audio.setMood('off');
    };
  }, [mission, battle, calm, onSuspend]);

  const halt = useCallback(
    (v: boolean) => {
      setMenu(v);
      game?.setMenu(v);
      if (v && game && !game.sim.over) game.onSave();
    },
    [game],
  );

  useEffect(() => {
    if (!game) return;
    game.onMenuKey = () => {
      if (!game.sim.over) halt(!game.menu);
    };
    const hide = () => {
      if (document.hidden && !game.sim.over) halt(true);
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', hide);
    };
  }, [game, halt]);

  return (
    <main className="battle">
      <div className="top boards">{game ? <TopBar game={game} name={tr(mission.name)} onMenu={() => halt(true)} /> : <div className="h-[calc(var(--u)*22)]" />}</div>
      <div ref={host} className="field relative overflow-hidden bg-sea">
        <canvas ref={canvas} className="absolute top-0 left-0" aria-label={t('battlefield')} />
        <div className="pointer-events-none absolute top-2 left-2 flex items-start gap-2">
          <canvas ref={staff} width={17} height={84} className={cn('staff', !game && 'invisible')} aria-hidden="true" />
          {game && <Tide game={game} />}
        </div>
        {game ? <Overlays game={game} /> : <p className="caption absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">{t('loading')}</p>}
      </div>
      <div className="cmd boards flex items-center justify-between gap-[calc(var(--u)*4)] p-[calc(var(--u)*3)]">{game && <Commands game={game} />}</div>
      <aside className="side boards flex flex-col gap-[calc(var(--u)*5)] p-[calc(var(--u)*5)]" aria-label={t('station')}>
        <canvas ref={mini} width={84} height={84} className="mini shrink-0 touch-none self-center outline-[length:var(--u)] outline-ink outline-solid max-lg:portrait:self-start" aria-label={t('miniChart')} />
        {game && <Yard game={game} />}
        {game && <Card game={game} />}
      </aside>
      {game && menu && !p.helpOpen && <Pause save={p.save} name={tr(mission.name)} onResume={() => halt(false)} onRestart={p.onRestart} onLeave={p.onLeave} onHelp={p.onHelp} onToggle={p.onToggle} />}
      {game && <End game={game} {...p} />}
    </main>
  );
}

/** "Rifles" is one squad, so counts read better as x2 than as "2 Rifles". */
const tag = (k: Kind, n: number) => (n > 1 ? `${tr(DEFS[k].name)} x${n}` : tr(DEFS[k].name));

const useHud = (g: Game): Hud => useSyncExternalStore(g.subscribe, g.hud);

function End({ game, battle, save, onResult, onSuspend, onNext, onRestart, onLeave }: { game: Game } & Props) {
  const h = useHud(game);
  const { ref } = battle;
  const duel = ref.kind === 'duel';
  const siege = game.mission.goal === 'siege';
  const old = useRef(ref.kind === 'mission' ? (save.best[ref.index]?.score ?? 0) : siege ? (save.siege?.score ?? 0) : (save.battle?.score ?? 0));
  const told = useRef(false);
  const [result, setResult] = useState<{ tally: Tally; earned: number } | null>(null);
  const won = h.over === 'won';
  // A finished battle has nothing left to come back to.
  useEffect(() => {
    if (h.over) onSuspend(null);
  }, [h.over, onSuspend]);
  useEffect(() => {
    if (!h.done || told.current) return;
    told.current = true;
    const tally: Tally = { ...game.sim.tally(), time: game.sim.clock };
    setResult({ tally, earned: won || siege ? onResult(tally, won) : 0 });
  }, [h.done, won, siege, game, onResult]);
  if (!result) return null;
  return (
    <Debrief
      {...result}
      won={won}
      siege={siege}
      duel={duel}
      stats={game.sim.stats}
      old={old.current}
      last={ref.kind === 'mission' && ref.index === MISSIONS.length - 1}
      name={tr(game.mission.name)}
      onNext={onNext}
      onRestart={onRestart}
      onLeave={onLeave}
    />
  );
}

function TopBar({ game, name, onMenu }: { game: Game; name: string; onMenu: () => void }) {
  const h = useHud(game);
  return (
    <div className="num flex h-[calc(var(--u)*22)] items-center justify-between gap-[calc(var(--u)*5)] pl-[calc(var(--u)*5)]">
      <p className="wide-only truncate text-foam">{name}</p>
      <div className="flex items-center gap-[calc(var(--u)*6)]">
        <p className="flex items-center gap-[calc(var(--u)*3)]" title={t('salt')}>
          <Icon name="salt" col="#f4f1e4" soft="#a9b3b3" />
          <span className="sr-only">{t('salt')}</span>
          <span className="min-w-[4ch]">{h.salt}</span>
          <span className="text-foam max-[379px]:sr-only">{t('perSec', h.income.toFixed(0))}</span>
        </p>
        <p className="flex items-center gap-[calc(var(--u)*3)]" title={t('crews')}>
          <Icon name="crew" col="#f3be40" soft="#dfa980" />
          <span className="sr-only">{t('crews')}</span>
          <span className={cn(h.crew >= h.cap && 'text-rose')}>
            {h.crew}/{h.cap}
          </span>
        </p>
      </div>
      <div className="flex h-full items-center">
        <p className="wide-only mr-[calc(var(--u)*6)]">{clock(h.time)}</p>
        <p className="mr-[calc(var(--u)*5)]">
          <span className="text-foam max-[420px]:sr-only">{t('score')} </span>
          <span className="text-oil" aria-live="off">
            {num(h.score)}
          </span>
        </p>
        <Press label={t(h.frozen ? 'unfreezeKey' : 'freezeKey')} on={h.frozen} onTap={() => game.freeze()} className="hit px-0">
          <Icon name={h.frozen ? 'play' : 'pause'} />
        </Press>
        <Press label={t('menuKey')} onTap={onMenu} className="hit px-0">
          <Icon name="menu" />
        </Press>
      </div>
    </div>
  );
}

const TIDE: Record<TidePhase, [Key, Key]> = {
  low: ['tideLow', 'tideLowNext'],
  rising: ['tideRising', 'tideRisingNext'],
  high: ['tideHigh', 'tideHighNext'],
  falling: ['tideFalling', 'tideFallingNext'],
};

function Tide({ game }: { game: Game }) {
  const { tide } = useHud(game);
  const [name, next] = TIDE[tide.name];
  const soon = tide.name === 'low' && tide.eta < 9;
  return (
    <div className="caption num flex flex-col gap-[calc(var(--u)*2)]" title={t('tideHelp')}>
      <span className={cn((tide.name === 'high' || tide.name === 'rising') && 'text-foam')}>{t(name)}</span>
      <span className={cn('text-chip', soon && 'blink text-rose')}>{t(next, clock(tide.eta))}</span>
    </div>
  );
}

const AIM: Partial<Record<Hud['mode'], Key>> = {
  box: 'aimBox',
  route: 'aimRoute',
  gunpost: 'aimGunpost',
  dyke: 'aimDyke',
  mine: 'aimMine',
  flare: 'aimFlare',
  mend: 'aimMend',
  salvo: 'aimSalvo',
};

function Overlays({ game }: { game: Game }) {
  const h = useHud(game);
  const key = h.mode === 'advance' ? (h.input === 'keys' ? 'aimFightKeys' : 'aimFight') : AIM[h.mode];
  const aim = key ? t(key) : '';
  return (
    <>
      <div className="pointer-events-none absolute top-2 right-2 flex max-w-[calc(100%-12.25rem)] flex-col items-end gap-1 text-right sm:max-w-[58%]">
        <p className="caption text-balance">{h.goal}</p>
        {h.goalBar >= 0 && (
          <div className="notch h-[calc(var(--u)*7)] w-[calc(var(--u)*100)] max-w-full bg-ink p-[calc(var(--u)*2)]" role="meter" aria-label={t('hull')} aria-valuenow={Math.round(h.goalBar * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-crim" style={{ width: `${h.goalBar * 100}%` }} />
          </div>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-2 left-2 flex max-w-[calc(100%-5rem)] flex-col items-start gap-1" aria-live="polite">
        {h.notes.map((n) => (
          <p key={n.id} className={cn('caption', n.tone === 'good' && 'text-leaf', n.tone === 'bad' && 'text-rose')}>
            {n.text}
          </p>
        ))}
        {h.frozen && !h.over && <p className="caption bg-enamel text-ink">{t('frozen')}</p>}
        {(aim || h.hint) && <p className="caption bg-oil text-ink">{aim || h.hint}</p>}
      </div>
      <div className="absolute right-2 bottom-2 flex flex-col gap-1">
        <Press label={t('speedKey')} on={h.speed === 2} onTap={() => game.faster()} className="num mb-1 hit flex-col gap-0 px-0">
          <span>x{h.speed}</span>
          <span className="key text-hint">V</span>
        </Press>
        {Array.from({ length: GROUPS }, (_, i) => (
          <Press
            key={i}
            label={h.groups[i] ? t('groupHas', i + 1, h.groups[i]) : t('groupStore', i + 1)}
            onTap={() => game.group(i, !h.groups[i] && h.movable > 0)}
            onHold={() => game.group(i, true)}
            className={cn('hit flex-col gap-0 px-0', !h.groups[i] && 'opacity-70')}
          >
            <span>
              {i + 1}
              <span className="key text-hint"> {'ZXC'[i]}</span>
            </span>
            {h.groups[i] > 0 && <span className="text-crim">{h.groups[i]}</span>}
          </Press>
        ))}
      </div>
    </>
  );
}

function Commands({ game }: { game: Game }) {
  const h = useHud(game);
  const idle = h.movable === 0;
  return (
    <>
      <div className="picked flex min-h-[calc(var(--u)*11)] min-w-0 flex-1 items-center gap-[calc(var(--u)*6)] overflow-hidden">
        {h.sel.length > 3 ? (
          <>
            <p className="shrink-0">{crewsWord(h.movable)}</p>
            <p className="truncate text-foam">{h.detail || h.sel.map((s) => tag(s.kind, s.n)).join(', ')}</p>
          </>
        ) : h.sel.length ? (
          <>
            {h.sel.map((s) => (
              <p key={s.kind} className="flex shrink-0 items-center gap-[calc(var(--u)*3)]">
                <span>{tag(s.kind, s.n)}</span>
                <Bar k={s.hp} />
              </p>
            ))}
            <p className="truncate text-foam">{h.detail}</p>
          </>
        ) : (
          <p className="truncate text-chip">{t('noneSelected')}</p>
        )}
      </div>
      <div className="orders">
        <Order name="all" k="Q" icon="all" onTap={() => game.all()} />
        <Order name="box" icon="box" on={h.mode === 'box'} onTap={() => game.boxMode()} className="touch-only" />
        <Order name="fight" k="E" icon="advance" on={h.mode === 'advance'} dim={idle} onTap={() => game.advance()} />
        <Order name="route" k="U" icon="route" on={h.mode === 'route'} dim={idle} onTap={() => game.route()} />
        <Order name="dig" k="F" icon="dig" dim={idle} onTap={() => game.dig()} />
        <Order name="back" k="R" icon="back" dim={idle} onTap={() => game.fallBack()} />
        <Order name="stop" k="G" icon="stop" dim={idle} onTap={() => game.stop()} className="touch-hide" />
      </div>
    </>
  );
}

function Order({ name, k, icon, on, dim, onTap, className }: { name: Key; k?: string; icon: IconName; on?: boolean; dim?: boolean; onTap: () => void; className?: string }) {
  return (
    <Press label={k ? `${t(name)} (${k})` : t(name)} on={on} disabled={dim} onTap={onTap} className={cn('order', className)}>
      <Icon name={icon} />
      <span>
        {t(name)}
        {k && <span className="key text-hint"> {k}</span>}
      </span>
    </Press>
  );
}

function Yard({ game }: { game: Game }) {
  const h = useHud(game);
  const [tab, setTab] = useState<'crews' | 'tools'>('crews');
  const { roster, tools } = game.mission;
  // Picking up a tool by its key brings its tab forward.
  const inHand = h.mode in TOOLS;
  useEffect(() => {
    if (inHand) setTab('tools');
  }, [inHand]);
  return (
    <div className="train">
      {tools.length > 0 && (
        <div className="tabs" role="tablist">
          <Press label={t('tabCrews')} on={tab === 'crews'} onTap={() => setTab('crews')} className="tab">
            {t('tabCrews')}
          </Press>
          <Press
            label={t('tabTools')}
            on={tab === 'tools'}
            onTap={() => {
              setTab('tools');
              game.sawTools();
            }}
            className="tab"
          >
            {t('tabTools')}
          </Press>
        </div>
      )}
      <div className="yard" role="group" aria-label={t(tab === 'crews' ? 'tabCrews' : 'tabTools')}>
        {tab === 'crews'
          ? roster.map((k) => <Slip key={k} of={k} hot={String(ROSTER.indexOf(k) + 1)} job={h.jobs[k]} poor={h.salt < DEFS[k].cost} onTap={() => game.train(k)} onHold={() => game.cancel(k)} />)
          : tools.map((k) => <Slip key={k} of={k} hot={TOOLS[k].key} wait={TOOLS[k].power ? h.waits[k as Power] : 0} poor={h.salt < TOOLS[k].cost} on={h.mode === k} onTap={() => game.tool(k)} />)}
      </div>
    </div>
  );
}

function Bar({ k }: { k: number }) {
  return (
    <span className="h-[calc(var(--u)*4)] w-[calc(var(--u)*18)] shrink-0 bg-ink p-[var(--u)]" aria-hidden="true">
      <span className={cn('block h-full', k > 0.6 ? 'bg-leaf' : k > 0.3 ? 'bg-oil' : 'bg-crim')} style={{ width: `${k * 100}%` }} />
    </span>
  );
}

/** Desktop only: a closer look at whatever is selected. */
function Card({ game }: { game: Game }) {
  const h = useHud(game);
  const first = h.sel[0];
  const of: Kind | Tool = h.mode in TOOLS ? (h.mode as Tool) : (first?.kind ?? game.mission.fresh[0] ?? 'rifles');
  return (
    <div className="card wide-only mt-auto flex min-h-0 flex-col gap-[calc(var(--u)*4)] overflow-hidden bg-tar p-[calc(var(--u)*4)] shadow-[inset_0_0_0_var(--u)_var(--color-ink)]">
      {h.sel.length > 1 && !(h.mode in TOOLS) ? (
        <ul className="flex flex-col gap-[calc(var(--u)*3)]">
          {h.sel.map((s) => (
            <li key={s.kind} className="flex items-center justify-between">
              <span>{tag(s.kind, s.n)}</span>
              <Bar k={s.hp} />
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="notch flex h-[calc(var(--u)*32)] shrink-0 items-center justify-center overflow-hidden bg-foam">
            <Art of={of} />
          </div>
          <p>{first && of === first.kind ? tag(first.kind, first.n) : about(of).name}</p>
          <p className="copy leading-tight text-chip">{about(of).blurb}</p>
        </>
      )}
    </div>
  );
}

/** One plate in the yard. The tide rises over it while the crew trains, and drains as a power recovers. */
function Slip({ of, hot, job, wait = 0, poor, on, onTap, onHold }: { of: Kind | Tool; hot: string; job?: { n: number; k: number }; wait?: number; poor: boolean; on?: boolean; onTap: () => void; onHold?: () => void }) {
  const d = about(of);
  const fill = job ? job.k : wait;
  return (
    <Press label={`${t('costSalt', d.name, d.cost)}. ${d.blurb}`} on={on} onTap={onTap} onHold={onHold} className="slip relative min-h-0 overflow-hidden px-0">
      <span className={cn('slip-art absolute inset-x-0 flex items-center justify-center overflow-hidden', (poor || wait > 0) && 'opacity-45')}>
        <Art of={of} />
      </span>
      {(job || wait > 0) && <span className="absolute inset-x-[var(--u)] bottom-[var(--u)] border-t-[length:var(--u)] border-foam bg-sea/60" style={{ height: `calc((100% - var(--u) * 2) * ${fill})` }} />}
      <span className="slip-name absolute bottom-[calc(var(--u)*3)] left-[calc(var(--u)*3)] leading-[0.75]">{d.name}</span>
      <span className={cn('slip-cost num absolute leading-[0.75]', poor && 'text-crim')}>{d.cost}</span>
      <span className="key absolute top-[calc(var(--u)*3)] left-[calc(var(--u)*3)] leading-[0.75] text-hint">{hot}</span>
      {job && <span className="slip-count notch num absolute bg-ink px-[calc(var(--u)*2.5)] pt-[calc(var(--u)*1.5)] pb-[calc(var(--u)*2)] leading-[0.75] text-enamel">{job.n}</span>}
    </Press>
  );
}
