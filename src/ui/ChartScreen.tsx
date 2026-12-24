import { useEffect, useRef, useState } from 'react';
import { GRADES, type Grade } from '../game/defs';
import { MISSIONS } from '../game/missions';
import { clock } from '../game/util';
import { dec, num, t, tr } from '../i18n';
import { cn } from '../utils/cn';
import { Choice, Entry, Icon, Plate, about } from './bits';
import { NODES, paintChart, paintSketch } from './chart';
import { medals, reached, spent, total, type Save } from './save';

interface Props {
  save: Save;
  start: number;
  onBegin: (i: number) => void;
  onGrade: (g: Grade) => void;
  onBack: () => void;
  onWorkshop: () => void;
}

export const grades = () => [0, 1, 2].map((g) => [g as Grade, t(`grade${g as Grade}`)] as const);

export function ChartScreen({ save, start, onBegin, onGrade, onBack, onWorkshop }: Props) {
  const top = reached(save);
  const [at, setAt] = useState(Math.min(start, top));
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  /** Short charts leave a strip free at the top for the buttons. */
  const [inset, setInset] = useState(0);
  const m = MISSIONS[at];
  const best = save.best[at];
  const free = medals(save) - spent(save.perks);

  useEffect(() => {
    const draw = () => {
      const r = host.current!.getBoundingClientRect();
      const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 2;
      const gap = r.height < 420 ? 46 / r.height : 0;
      setInset(gap);
      paintChart(canvas.current!, Math.ceil(r.width / u), Math.ceil(r.height / u), top, gap);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(host.current!);
    return () => ro.disconnect();
  }, [top]);

  useEffect(() => paintSketch(map.current!, m.map, m.seed, 168), [m]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const d = e.code === 'ArrowRight' || e.code === 'ArrowUp' ? 1 : e.code === 'ArrowLeft' || e.code === 'ArrowDown' ? -1 : 0;
      if (d) {
        e.preventDefault();
        setAt((i) => Math.max(0, Math.min(top, i + d)));
      } else if (e.code === 'Escape') onBack();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [top, onBack]);

  return (
    <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_calc(var(--u)*210)] lg:grid-rows-1 landscape:max-lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] landscape:max-lg:grid-rows-1">
      <div ref={host} className="relative min-h-0 overflow-hidden">
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        <nav aria-label={t('missions')}>
          {MISSIONS.map((mission, i) => {
            const [x, y] = NODES[i];
            const open = i <= top;
            const b = save.best[i];
            const name = tr(mission.name);
            return (
              <div key={i} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${x * 100}%`, top: `${(inset + y * (1 - inset)) * 100}%` }}>
                <Plate
                  aria-label={!open ? t('missionLocked', i + 1) : b ? t('missionRank', i + 1, name, b.rank) : t('missionAria', i + 1, name)}
                  aria-current={i === at}
                  disabled={!open}
                  on={i === at}
                  onClick={() => setAt(i)}
                  className="hit gap-[var(--u)] px-0"
                >
                  {open ? <span className="num">{i + 1}</span> : <Icon name="lock" col="#4b4148" soft="#8d826d" />}
                  {b && <span className="text-crim">{b.rank}</span>}
                </Plate>
                {open && <span className={cn('copy pointer-events-none absolute top-full mt-1 px-1 leading-none whitespace-nowrap max-lg:hidden', i === at ? 'bg-ink py-1 text-enamel' : 'bg-[#dcc27c] text-ink')}>{name}</span>}
              </div>
            );
          })}
        </nav>
        <div className="absolute top-2 left-2 flex gap-1">
          <Plate onClick={onBack}>
            <Icon name="back" /> <span className="max-sm:hidden">{t('toTitle')}</span>
          </Plate>
          <Plate onClick={onWorkshop} on={free > 0}>
            {t('workshop')}
            {free > 0 && (
              <span className="num flex items-center gap-1">
                <Icon name="medal" col="#b82c50" soft="#a8661a" />
                {free}
              </span>
            )}
          </Plate>
        </div>
        <p className="caption num absolute top-2 right-2 max-[400px]:hidden">{t('totalShort', num(total(save)))}</p>
      </div>

      <section className="boards flex min-h-0 min-w-0 flex-col gap-3 p-3 max-lg:portrait:max-h-[62dvh]" aria-live="polite">
        <div className="sheet flex min-h-0 flex-1 flex-col p-[calc(var(--u)*11)]">
          <div className="scroll min-h-0 flex-1 pr-1">
            <p>{t('mission', at + 1)}</p>
            <h2 className="big mt-1">{tr(m.name)}</h2>
            <p className="num mt-2 flex flex-wrap gap-x-5 gap-y-1">
              <span>{m.goal === 'hold' ? t('holdFor', m.tides!) : t('target', clock(m.par))}</span>
              <span className="text-crim">{best ? t('best', num(best.score), best.rank) : t('notWon')}</span>
            </p>
            <p className="copy mt-3">{tr(m.brief)}</p>
            {m.fresh.map((k) => (
              <div key={k} className="mt-4">
                <Entry of={k} title={<p className="text-crim">{t('fresh', about(k).name)}</p>} />
              </div>
            ))}
            <figure className="mt-4 max-lg:hidden">
              <canvas ref={map} className="block h-auto w-[calc(var(--u)*168)] max-w-full outline-[length:var(--u)] outline-ink outline-solid" aria-hidden="true" />
              <Legend />
            </figure>
          </div>
        </div>
        <div className="[&_legend]:sr-only">
          <Choice label={t('grade')} value={save.grade} options={grades()} onPick={onGrade} />
        </div>
        <Plate tone="oil" autoFocus className="min-h-[calc(var(--u)*27)] text-[calc(var(--u)*18.6667)]" onClick={() => onBegin(at)}>
          {t('begin')}
          {save.grade !== 1 && <span className="num text-[calc(var(--u)*9.3333)]">{t('scoreTimes', dec(GRADES[save.grade].score))}</span>}
        </Plate>
      </section>
    </main>
  );
}

export function Legend() {
  return (
    <figcaption className="copy mt-2 flex flex-wrap gap-x-4 leading-tight">
      <Mark col="#e0a02a">{t('you')}</Mark>
      <Mark col="#b82c50">{t('enemy')}</Mark>
      <Mark col="#ffffff">{t('works')}</Mark>
    </figcaption>
  );
}
function Mark({ col, children }: { col: string; children: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="m-[var(--u)] h-[calc(var(--u)*4)] w-[calc(var(--u)*4)] outline-[length:var(--u)] outline-ink outline-solid" style={{ background: col }} />
      {children}
    </span>
  );
}
