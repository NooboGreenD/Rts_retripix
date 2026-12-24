import { useEffect, useRef, useState } from 'react';
import { MISSIONS } from '../game/missions';
import { clock } from '../game/util';
import { getLang, num, t, tr } from '../i18n';
import { Icon, Plate } from './bits';
import { missionOf } from './refs';
import { packSave, total, wins, type Save, type Suspended } from './save';
import { TitleScene } from './title-scene';

interface Props {
  save: Save;
  suspended: Suspended | null;
  calm: boolean;
  onResume: () => void;
  onCampaign: () => void;
  onSkirmish: () => void;
  onHelp: () => void;
  onToggle: (k: 'sound' | 'music') => void;
  onLang: () => void;
  /** Adopt the contents of a save file; false when the file does not fit. */
  onLoad: (text: string) => boolean;
}

/** Fetch this very page and hand it over as a file. */
async function download() {
  const html = await (await fetch(location.href)).text();
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'malaya-voda.html' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function Title({ save, suspended, calm, onResume, onCampaign, onSkirmish, onHelp, onToggle, onLang, onLoad }: Props) {
  const host = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState('');
  const noteTimer = useRef(0);
  useEffect(() => () => clearTimeout(noteTimer.current), []);
  const flash = (s: string) => {
    setNote(s);
    clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(''), 2800);
  };
  const saveToFile = () => {
    const url = URL.createObjectURL(new Blob([packSave(save)], { type: 'application/octet-stream' }));
    const day = new Date().toISOString().slice(0, 10);
    const a = Object.assign(document.createElement('a'), { href: url, download: `malaya-voda-save-${day}.mvsave` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    flash(t('fileSaved'));
  };
  const loadFromFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.mvsave,.json,.txt,text/plain,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then(
        (text) => flash(onLoad(text) ? t('fileLoaded') : t('fileBad')),
        () => flash(t('fileBad')),
      );
    };
    input.click();
  };
  const lang = getLang();
  useEffect(() => {
    const s = new TitleScene(canvas.current!, host.current!, calm, lang === 'ru' ? ['МАЛАЯ', 'ВОДА'] : ['LOW', 'WATER']);
    return () => s.destroy();
  }, [calm, lang]);
  const won = wins(save);
  const main = 'min-h-[calc(var(--u)*27)] text-[calc(var(--u)*18.6667)]';
  return (
    <main ref={host} className="relative h-dvh overflow-hidden">
      <h1 className="sr-only">{t('title')}</h1>
      <canvas ref={canvas} className="absolute top-0 left-0" aria-hidden="true" />
      <div className="absolute inset-x-0 bottom-[max(4dvh,env(safe-area-inset-bottom))] flex justify-center px-4">
        <div className="boards notch flex w-full max-w-[calc(var(--u)*210)] flex-col gap-[calc(var(--u)*4)] p-[calc(var(--u)*7)] text-center">
          <p className="leading-tight text-balance short:hidden">{t('tagline')}</p>
          {suspended && (
            <Plate tone="oil" autoFocus onClick={onResume} className="min-h-[calc(var(--u)*27)] flex-col gap-1 py-2">
              <span className="text-[calc(var(--u)*18.6667)] leading-[0.8]">{t('resume')}</span>
              <span className="num">
                {tr(missionOf(suspended.ref).name)}, {clock(suspended.state.clock)}
              </span>
            </Plate>
          )}
          <div className={suspended ? 'grid grid-cols-2 gap-[calc(var(--u)*3)]' : 'grid gap-[calc(var(--u)*3)] short:grid-cols-[1.4fr_1fr]'}>
            <Plate tone={suspended ? 'enamel' : 'oil'} autoFocus={!suspended} onClick={onCampaign} className={suspended ? 'px-2' : main}>
              {t('campaign')}
            </Plate>
            <Plate onClick={onSkirmish} className={suspended ? 'px-2' : ''}>
              {t('skirmish')}
            </Plate>
          </div>
          {won > 0 && <p className="num text-foam short:hidden">{t('progress', won, MISSIONS.length, num(total(save)))}</p>}
          {note && (
            <p className="num text-foam" role="status">
              {note}
            </p>
          )}
          <div className="flex flex-wrap gap-[calc(var(--u)*3)]">
            <Plate className="flex-[1_0_9rem]" onClick={onHelp}>
              {t('howto')}
            </Plate>
            <div className="flex flex-[1_0_auto] flex-wrap gap-[calc(var(--u)*3)] [&>*]:min-w-[calc(var(--u)*22)] [&>*]:flex-1 [&>*]:px-0">
              <Plate aria-label={t(save.sound ? 'soundOff' : 'soundOn')} title={t(save.sound ? 'soundOff' : 'soundOn')} onClick={() => onToggle('sound')}>
                <Icon name={save.sound ? 'sound' : 'mute'} />
              </Plate>
              <Plate aria-label={t(save.music ? 'musicOff' : 'musicOn')} title={t(save.music ? 'musicOff' : 'musicOn')} onClick={() => onToggle('music')}>
                <Icon name="music" col={save.music ? undefined : '#a89b7c'} />
              </Plate>
              <Plate lang={lang === 'ru' ? 'en' : 'ru'} aria-label={lang === 'ru' ? 'English' : 'Русский'} title={lang === 'ru' ? 'English' : 'Русский'} onClick={onLang}>
                {lang === 'ru' ? 'EN' : 'РУ'}
              </Plate>
              <Plate aria-label={t('saveFile')} title={t('saveFile')} onClick={saveToFile}>
                <Icon name="save" />
              </Plate>
              <Plate aria-label={t('loadFile')} title={t('loadFile')} onClick={loadFromFile}>
                <Icon name="up" />
              </Plate>
              {location.protocol.startsWith('http') && (
                <Plate aria-label={t('download')} title={t('download')} onClick={() => void download().catch(() => {})}>
                  <Icon name="down" />
                </Plate>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
