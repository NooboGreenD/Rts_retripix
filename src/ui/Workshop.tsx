import { NO_PERKS, PERKS, PERK_ORDER, perkCost, type Perks } from '../game/defs';
import { t, tr } from '../i18n';
import { cn } from '../utils/cn';
import { Dialog, Icon, Plate, useEscape } from './bits';
import { medals, spent, type Save } from './save';

/** Medals from the campaign buy lasting upgrades. They can always be swapped. */
export function Workshop({ save, onPerks, onClose }: { save: Save; onPerks: (p: Perks) => void; onClose: () => void }) {
  useEscape(onClose);
  const all = medals(save);
  const left = all - spent(save.perks);
  return (
    <Dialog label={t('workshop')} className="max-w-[calc(var(--u)*380)]">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="big">{t('workshop')}</h2>
          <p className="num mt-2 text-crim">{t('medals', left, all)}</p>
        </div>
        <Plate tone="oil" autoFocus onClick={onClose}>
          {t('close')}
        </Plate>
      </div>
      <div className="scroll min-h-0 flex-1 pr-2">
        <p className="copy">{t('medalRule')}</p>
        <ul className="mt-4 grid gap-x-8 gap-y-3 md:grid-cols-2">
          {PERK_ORDER.map((k) => {
            const d = PERKS[k];
            const n = save.perks[k];
            const full = n >= d.max;
            const cost = perkCost(n);
            return (
              <li key={k} className="flex items-center gap-3">
                <span className="notch flex hit shrink-0 items-center justify-center bg-foam">
                  <Icon name={k} col="#17131d" soft="#4a807f" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {tr(d.name)}
                    <span className="flex gap-[var(--u)]" role="img" aria-label={t('perkLevel', n, d.max)}>
                      {Array.from({ length: d.max }, (_, i) => (
                        <span key={i} className={cn('h-[calc(var(--u)*5)] w-[calc(var(--u)*5)] shadow-[inset_0_0_0_var(--u)_var(--color-ink)]', i < n && 'bg-crim')} />
                      ))}
                    </span>
                  </p>
                  <p className="copy mt-1 leading-tight">{tr(d.blurb)}</p>
                </div>
                <Plate
                  aria-label={full ? t('perkMax') : t('perkBuy', tr(d.name), cost)}
                  disabled={full || left < cost}
                  onClick={() => onPerks({ ...save.perks, [k]: n + 1 })}
                  className="num w-[calc(var(--u)*30)] shrink-0 gap-2 px-0"
                >
                  {full ? (
                    <Icon name="tick" />
                  ) : (
                    <>
                      {cost}
                      <Icon name="medal" col="#b82c50" soft="#a8661a" />
                    </>
                  )}
                </Plate>
              </li>
            );
          })}
        </ul>
        <Plate className="mt-5" disabled={!spent(save.perks)} onClick={() => onPerks(NO_PERKS)}>
          {t('perkReset')}
        </Plate>
      </div>
    </Dialog>
  );
}
