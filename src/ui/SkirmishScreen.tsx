import { useEffect, useMemo, useRef } from 'react';
import type { Grade } from '../game/defs';
import { duelMap, duelMission, foeNote, type Duel } from '../game/skirmish';
import { num, t, tidesWord } from '../i18n';
import { Choice, Icon, Plate } from './bits';
import { paintSketch } from './chart';
import { Legend, grades } from './ChartScreen';
import type { Save } from './save';

interface Props {
  save: Save;
  onChange: (d: Duel) => void;
  onGrade: (g: Grade) => void;
  onBegin: () => void;
  onBack: () => void;
  onWorkshop: () => void;
}

export function SkirmishScreen({ save, onChange, onGrade, onBegin, onBack, onWorkshop }: Props) {
  const d = save.duel;
  const siege = d.mode === 'siege';
  const map = useRef<HTMLCanvasElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const { mode, land, size, foe, seed } = d;
  const rows = useMemo(() => duelMap({ mode, land, size, foe, seed, tide: 1 }), [mode, land, size, foe, seed]);
  const ground = useMemo(() => duelMission({ mode, land, size, foe, seed, tide: 1 }).seed, [mode, land, size, foe, seed]);

  useEffect(() => {
    const draw = () => {
      // Whole pixels only, as large as the space allows.
      const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 2;
      const r = host.current!.getBoundingClientRect();
      const fit = Math.min(r.width / rows[0].length, r.height / rows.length);
      const w = Math.max(60, Math.floor((fit * rows[0].length) / u));
      paintSketch(map.current!, rows, ground, w);
      map.current!.style.width = `${w * u}px`;
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(host.current!);
    return () => ro.disconnect();
  }, [rows, ground]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.code === 'Escape' && onBack();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onBack]);

  const set = (p: Partial<Duel>) => onChange({ ...d, ...p });
  const record = siege ? save.siege && t('recSiege', tidesWord(save.siege.tides)) : save.battle && t('recBattle', num(save.battle.score));
  return (
    <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,0.62fr)_minmax(0,1fr)] bg-shoal lg:grid-cols-[minmax(0,1fr)_calc(var(--u)*230)] lg:grid-rows-1 landscape:max-lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.1fr)] landscape:max-lg:grid-rows-1">
      <div className="flex min-h-0 min-w-0 flex-col gap-2 p-2">
        <div className="flex flex-wrap items-center gap-1">
          <Plate onClick={onBack}>
            <Icon name="back" /> <span className="max-sm:hidden landscape:max-lg:hidden">{t('toTitle')}</span>
          </Plate>
          <Plate onClick={onWorkshop} className="max-sm:hidden landscape:max-lg:hidden">
            {t('workshop')}
          </Plate>
          <Plate onClick={() => set({ seed: 1000 + Math.floor(Math.random() * 9000) })}>
            <Icon name="dice" /> {t('reroll')}
          </Plate>
        </div>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center lg:p-6">
          <div ref={host} className="flex min-h-0 w-full flex-1 items-center justify-center">
            <canvas ref={map} className="block outline-[length:calc(var(--u)*2)] outline-ink outline-solid" aria-hidden="true" />
          </div>
          <div className="caption mt-4 max-lg:hidden [&_.copy]:mt-0">
            <Legend />
          </div>
        </div>
      </div>
      <section className="boards flex min-h-0 min-w-0 flex-col gap-3 p-3">
        <div className="sheet flex min-h-0 flex-1 flex-col p-[calc(var(--u)*11)]">
          <div className="scroll min-h-0 flex-1 pr-1">
            <h2 className="big">{t('skirmish')}</h2>
            <p className="num mt-2 flex flex-wrap gap-x-5 gap-y-1">
              <span>{t('mapNo', d.seed)}</span>
              <span className="text-crim">{record || t('noRecord')}</span>
            </p>
            <div className="mt-4 flex flex-col gap-4">
              <Choice label={t('mode')} value={d.mode} onPick={(v) => set({ mode: v })} options={[['battle', t('modeBattle')], ['siege', t('modeSiege')]] as const} note={t(siege ? 'modeSiegeNote' : 'modeBattleNote')} />
              {!siege && <Choice label={t('foe')} value={d.foe} onPick={(v) => set({ foe: v })} options={[[0, t('foe0')], [1, t('foe1')], [2, t('foe2')]] as const} note={foeNote(d)} />}
              <Choice label={t('land')} value={d.land} onPick={(v) => set({ land: v })} options={[[0, t('land0')], [1, t('land1')], [2, t('land2')], [3, t('land3')]] as const} />
              <Choice label={t('size')} value={d.size} onPick={(v) => set({ size: v })} options={[[0, t('size0')], [1, t('size1')], [2, t('size2')]] as const} />
              <Choice label={t('tideSpeed')} value={d.tide} onPick={(v) => set({ tide: v })} options={[[0, t('tide0')], [1, t('tide1')], [2, t('tide2')]] as const} />
              <Choice label={t('grade')} value={save.grade} options={grades()} onPick={onGrade} />
            </div>
          </div>
        </div>
        <Plate tone="oil" autoFocus className="min-h-[calc(var(--u)*27)] text-[calc(var(--u)*18.6667)]" onClick={onBegin}>
          {t('begin')}
        </Plate>
      </section>
    </main>
  );
}
