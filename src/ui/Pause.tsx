import { t } from '../i18n';
import { Dialog, Icon, Plate } from './bits';
import type { Save } from './save';

interface Props {
  save: Save;
  name: string;
  onResume: () => void;
  onRestart: () => void;
  onLeave: () => void;
  onHelp: () => void;
  onToggle: (k: 'sound' | 'music') => void;
}

export function Pause({ save, name, onResume, onRestart, onLeave, onHelp, onToggle }: Props) {
  return (
    <Dialog label={t('paused')} className="max-w-[calc(var(--u)*190)] short:max-w-[calc(var(--u)*300)]">
      <h2 className="big">{t('paused')}</h2>
      <p className="copy mt-1 mb-4 short:mb-2">{name}</p>
      <div className="scroll grid gap-2 short:grid-cols-2">
        <Plate tone="oil" autoFocus onClick={onResume} className="col-span-full">
          {t('resumeGame')}
        </Plate>
        <Plate onClick={onHelp}>{t('howto')}</Plate>
        <div className="grid grid-cols-2 gap-2 [&>*]:px-1">
          <Plate aria-pressed={save.sound} onClick={() => onToggle('sound')}>
            <Icon name={save.sound ? 'sound' : 'mute'} /> {t(save.sound ? 'soundLabelOn' : 'soundLabelOff')}
          </Plate>
          <Plate aria-pressed={save.music} onClick={() => onToggle('music')}>
            <Icon name="music" /> {t(save.music ? 'musicLabelOn' : 'musicLabelOff')}
          </Plate>
        </div>
        <Plate onClick={onRestart}>{t('restart')}</Plate>
        <Plate onClick={onLeave}>{t('saveLeave')}</Plate>
      </div>
    </Dialog>
  );
}
