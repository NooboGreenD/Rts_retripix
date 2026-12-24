import { useEffect, useState } from 'react';
import { audio } from '../game/audio';
import { GRADES } from '../game/defs';
import type { Sim, Stats } from '../game/sim';
import { clock } from '../game/util';
import { dec, num, t, tidesWord } from '../i18n';
import { cn } from '../utils/cn';
import { Dialog, Icon, Plate } from './bits';

export type Tally = ReturnType<Sim['tally']> & { time: number };

interface Props {
  tally: Tally;
  won: boolean;
  siege: boolean;
  duel: boolean;
  stats: Stats;
  /** Best score before this battle. */
  old: number;
  /** Medals this result adds. */
  earned: number;
  last: boolean;
  name: string;
  onNext: () => void;
  onRestart: () => void;
  onLeave: () => void;
}

export function Debrief({ tally, won, siege, duel, stats, old, earned, last, name, onNext, onRestart, onLeave }: Props) {
  // A siege always ends in defeat, so the result is what counts.
  const scored = won || siege;
  const rows = tally.parts.length;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!scored || shown > rows + 1) return;
    const id = setTimeout(() => {
      setShown(shown + 1);
      audio.play(shown === rows ? 'taken' : 'tick', 0.8);
    }, 280);
    return () => clearTimeout(id);
  }, [scored, shown, rows]);
  const summed = shown > rows;
  const grade = GRADES[tally.grade].score;
  const title = siege ? t('siegeOver') : won ? t(last ? 'wonAll' : 'won') : t('lostStation');

  return (
    <Dialog label={title} className="max-w-[calc(var(--u)*220)] short:py-[calc(var(--u)*9)]">
      <div className="scroll relative">
        <p>{name}</p>
        <h2 className="big mt-1">{title}</h2>
        {siege && <p className="mt-2 text-crim">{tidesWord(tally.tides)}</p>}
        {scored ? (
          <>
            <dl className="num mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
              {tally.parts.map((p, i) => (
                <div key={p.key} className={cn('contents', i >= shown && 'invisible')}>
                  <dt>{t(p.key)}</dt>
                  <dd className="text-right">{num(p.n)}</dd>
                </div>
              ))}
              {tally.mult !== 1 && (
                <div className={cn('contents', !summed && 'invisible')}>
                  <dt>{t('pMission')}</dt>
                  <dd className="text-right">x{dec(tally.mult)}</dd>
                </div>
              )}
              {grade !== 1 && (
                <div className={cn('contents', !summed && 'invisible')}>
                  <dt>{t('pGrade', t(`grade${tally.grade}`))}</dt>
                  <dd className="text-right">x{dec(grade)}</dd>
                </div>
              )}
            </dl>
            <div className={cn('mt-3 flex items-end justify-between border-t-[length:var(--u)] border-ink pt-3', !summed && 'invisible')}>
              <div className="num">
                <p className="big">{num(tally.total)}</p>
                <p className="mt-1 text-crim">{tally.total <= old ? t('oldRecord', num(old)) : old ? t('newRecord', num(old)) : duel ? '' : t('firstWin')}</p>
                {earned > 0 && (
                  <p className="mt-2 flex items-center gap-2">
                    <Icon name="medal" col="#b82c50" soft="#a8661a" /> {t('earned', earned)}
                  </p>
                )}
              </div>
              {summed && (
                <p className="stamp notch flex h-[calc(var(--u)*34)] w-[calc(var(--u)*34)] shrink-0 items-center justify-center bg-crim text-[calc(var(--u)*28)] text-paper" aria-label={t('rankAria', tally.rank)}>
                  {tally.rank}
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="copy mt-3">{t(stats.lost > stats.kills ? 'loseWorn' : 'loseGuard')}</p>
            {tally.grade > 0 && !duel && <p className="copy mt-2">{t('loseEasier')}</p>}
          </>
        )}
        <p className="copy num mt-4 leading-tight">{t('playedFor', clock(tally.time), stats.kills, stats.lost, stats.taken)}</p>
      </div>
      <div className="mt-5 flex flex-col gap-2">
        {won && !duel ? (
          <Plate tone="oil" autoFocus onClick={onNext}>
            {t(last ? 'toChart' : 'next')}
          </Plate>
        ) : (
          <Plate tone="oil" autoFocus onClick={onRestart}>
            {t(scored ? 'again' : 'retry')}
          </Plate>
        )}
        <div className="flex gap-2 [&>*]:flex-1">
          {won && !duel && <Plate onClick={onRestart}>{t('again')}</Plate>}
          {!(won && last && !duel) && <Plate onClick={onLeave}>{t(duel ? 'toSetup' : 'toChart')}</Plate>}
        </div>
      </div>
    </Dialog>
  );
}
