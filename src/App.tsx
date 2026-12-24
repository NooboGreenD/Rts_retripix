import { useCallback, useEffect, useRef, useState } from 'react';
import { audio } from './game/audio';
import type { Grade, Perks } from './game/defs';
import { MISSIONS } from './game/missions';
import { setLang, tr } from './i18n';
import { Battle } from './ui/Battle';
import { ChartScreen } from './ui/ChartScreen';
import type { Tally } from './ui/Debrief';
import { Help } from './ui/Help';
import { missionOf } from './ui/refs';
import { load, loadBattle, medals, reached, store, storeBattle, unpackSave, type Ref, type Save, type Suspended } from './ui/save';
import { SkirmishScreen } from './ui/SkirmishScreen';
import { Title } from './ui/Title';
import { Workshop } from './ui/Workshop';

type Screen = 'title' | 'chart' | 'skirmish' | 'battle';
interface Running {
  ref: Ref;
  grade: Grade;
  perks: Perks;
  saved?: Suspended;
}

const calm = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const [save, setSave] = useState<Save>(load);
  // Set before anything below asks for a string.
  setLang(save.lang);
  const [screen, setScreen] = useState<Screen>('title');
  const [sheet, setSheet] = useState<'' | 'help' | 'workshop'>('');
  const [index, setIndex] = useState(() => reached(save));
  const [battle, setBattle] = useState<Running | null>(null);
  /** Bumped to rebuild the battle from scratch. */
  const [run, setRun] = useState(0);
  const [suspended, setSuspended] = useState<Suspended | null>(loadBattle);
  const latest = useRef(save);
  latest.current = save;

  useEffect(() => {
    store(save);
    audio.sound = save.sound;
    audio.music = save.music;
    audio.apply();
  }, [save]);

  const patch = useCallback((p: Partial<Save>) => setSave((s) => ({ ...s, ...p })), []);
  const toggle = useCallback((k: 'sound' | 'music') => setSave((s) => ({ ...s, [k]: !s[k] })), []);

  useEffect(() => {
    const wake = () => audio.unlock();
    const key = (e: KeyboardEvent) => {
      wake();
      if ((e.code === 'Digit0' || e.code === 'Numpad0') && !e.repeat && !e.ctrlKey && !e.metaKey) toggle('sound');
    };
    const hide = () => audio.hush(document.hidden);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', key);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [toggle]);

  useEffect(() => {
    if (screen !== 'battle') audio.setMood('calm');
  }, [screen]);

  const suspend = useCallback((s: Suspended | null) => {
    storeBattle(s);
    setSuspended(s);
  }, []);

  /** Replace the local progress with the contents of a save file. */
  const adopt = useCallback(
    (text: string) => {
      const pack = unpackSave(text);
      if (!pack) return false;
      setSave(pack.save);
      setIndex(reached(pack.save));
      suspend(pack.battle);
      return true;
    },
    [suspend],
  );

  const begin = (ref: Ref, saved?: Suspended) => {
    if (!saved) suspend(null);
    if (ref.kind === 'mission') setIndex(ref.index);
    setBattle({ ref, grade: saved?.state.grade ?? save.grade, perks: saved?.state.perks ?? save.perks, saved });
    setRun((r) => r + 1);
    setScreen('battle');
  };

  const result = useCallback(
    (tally: Tally, won: boolean) => {
      if (!battle) return 0;
      const s = latest.current;
      const { ref } = battle;
      let next = s;
      if (ref.kind === 'mission') {
        const old = s.best[ref.index];
        if (won && (!old || tally.total > old.score)) next = { ...s, best: { ...s.best, [ref.index]: { score: tally.total, rank: tally.rank, time: Math.round(tally.time), grade: tally.grade } } };
      } else if (ref.duel.mode === 'siege') {
        if (!s.siege || tally.total > s.siege.score) next = { ...s, siege: { tides: tally.tides, score: tally.total } };
      } else if (won && (!s.battle || tally.total > s.battle.score)) next = { ...s, battle: { score: tally.total, name: tr(missionOf(ref).name) } };
      if (next !== s) setSave(next);
      return Math.max(0, medals(next) - medals(s));
    },
    [battle],
  );

  const title = useCallback(() => setScreen('title'), []);
  const close = useCallback(() => setSheet(''), []);
  const leave = useCallback(() => setScreen(battle?.ref.kind === 'duel' ? 'skirmish' : 'chart'), [battle]);

  return (
    <>
      {screen === 'title' && (
        <Title
          save={save}
          suspended={suspended}
          calm={calm}
          onResume={() => suspended && begin(suspended.ref, suspended)}
          onCampaign={() => setScreen('chart')}
          onSkirmish={() => setScreen('skirmish')}
          onHelp={() => setSheet('help')}
          onToggle={toggle}
          onLang={() => patch({ lang: save.lang === 'ru' ? 'en' : 'ru' })}
          onLoad={adopt}
        />
      )}
      {screen === 'chart' && <ChartScreen save={save} start={index} onBack={title} onWorkshop={() => setSheet('workshop')} onGrade={(grade) => patch({ grade })} onBegin={(i) => begin({ kind: 'mission', index: i })} />}
      {screen === 'skirmish' && <SkirmishScreen save={save} onBack={title} onWorkshop={() => setSheet('workshop')} onChange={(duel) => patch({ duel })} onGrade={(grade) => patch({ grade })} onBegin={() => begin({ kind: 'duel', duel: save.duel })} />}
      {screen === 'battle' && battle && (
        <Battle
          key={run}
          battle={battle}
          calm={calm}
          save={save}
          helpOpen={sheet !== ''}
          onResult={result}
          onSuspend={suspend}
          onLeave={leave}
          onNext={() => {
            setIndex((i) => Math.min(MISSIONS.length - 1, i + 1));
            setScreen('chart');
          }}
          onRestart={() => begin(battle.ref)}
          onHelp={() => setSheet('help')}
          onToggle={toggle}
        />
      )}
      {sheet === 'help' && <Help onClose={close} />}
      {sheet === 'workshop' && <Workshop save={save} onPerks={(perks) => patch({ perks })} onClose={close} />}
    </>
  );
}
