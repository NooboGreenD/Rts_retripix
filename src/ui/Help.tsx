import { useState } from 'react';
import { ROSTER, TOOLS, TOOL_ORDER } from '../game/defs';
import { t, tr, type Both } from '../i18n';
import { Dialog, Entry, Plate, about, useEscape } from './bits';

const RULES: { h: Both; p: Both }[] = [
  {
    h: ['Захватите землю', 'Win the ground'],
    p: [
      'Пехота берёт солеварни. Каждая платит соль, а на соль маяк набирает отряды. Разрушьте насосную, и бой выигран. Потеряете маяк, и бой проигран.',
      'Squads on foot can take a saltworks. Each one you hold pays salt, and salt trains crews at your station. Destroy the pump house to win. Lose your station and you lose.',
    ],
  },
  {
    h: ['Следите за водой', 'Watch the tide'],
    p: [
      'На затопленном илу отряды идут вдвое медленнее и получают на треть больше урона. Наступайте в отлив. Полосатая рейка показывает глубину и время до перемены.',
      'When the mud floods, crews on it move at less than half speed and take a third more damage. Attack on the ebb. The striped staff shows how deep it is and when it turns.',
    ],
  },
  {
    h: ['Используйте местность', 'Use the land'],
    p: [
      'Дамбы не тонут, и пушки с них бьют дальше. В камышах пехота не видна, пока не стреляет. В окопе урон меньше на 40%. У маяка и солеварен отряды чинятся сами.',
      'Dyke roads never flood, and guns reach further from them. Reeds hide squads until they fire. Crews that dig in take 40% less damage. Anyone hurt mends near your station or a saltworks.',
    ],
  },
  {
    h: ['Подбирайте ответ', 'Pick the right answer'],
    p: [
      'Гарпуны бьют броню. Стрелки бьют гарпуны. Танкетки давят стрелков. Мортиры ломают орудия и толпу. Глиссеры догоняют мортиры.',
      'Harpoons beat armour. Rifles beat Harpoons. Crawlers beat Rifles. Mortars break gun posts and crowds. Skimmers run down Mortars.',
    ],
  },
  {
    h: ['Пользуйтесь штабом', 'Use your tools'],
    p: [
      'Во вкладке «Штаб» строят орудия, насыпи и мины. Там же вызывают ракету, починку и залп. Приёмы стоят соли и готовы не сразу. Новые открываются по ходу кампании.',
      'The Tools tab builds gun posts, embankments and mines, and calls in flares, repairs and broadsides. Each costs salt, and calls need time before the next. The campaign unlocks them one by one.',
    ],
  },
  {
    h: ['Счёт и медали', 'Score and medals'],
    p: [
      'Очки дают за врагов и солеварни, а победа добавляет за время, уцелевших и целый маяк. Звание от C до S приносит медали. На них в мастерской покупают улучшения.',
      'You score for enemies and saltworks. Winning adds time left, crews alive and an intact station. Your rank, C to S, earns medals that buy upgrades in the workshop.',
    ],
  },
];

const CONTROLS: { mouse: [Both, Both][]; touch: [Both, Both][]; keyboard: [Both, Both][] } = {
  mouse: [
    [['Щелчок по отряду', 'Click a crew'], ['Выбрать. Shift добавляет', 'Select it. Shift adds more']],
    [['Протянуть', 'Drag'], ['Обвести отряды рамкой', 'Draw a box around crews']],
    [['Двойной щелчок', 'Double-click a crew'], ['Выбрать все такие отряды на экране', 'Select every crew of that type in view']],
    [['Щелчок или правая кнопка', 'Click or right-click'], ['Послать выбранных: идти, атаковать, занять солеварню', 'Send the selected crews to go there, attack, or take a saltworks']],
    [['Щелчок с Shift', 'Shift and click'], ['Добавить точку в путь', 'Add a point to the route']],
    [['Протянуть правой кнопкой', 'Right-drag or screen edge'], ['Двигать карту. Помогут и края экрана, и маленькая карта', 'Look around. Clicking the small chart works too']],
    [['Колесо', 'Wheel'], ['Масштаб', 'Zoom']],
    [['Правый щелчок в списке', 'Right-click a plate'], ['Отменить набор и вернуть соль', 'Cancel training for a full refund']],
  ],
  touch: [
    [['Нажать на отряд', 'Tap a crew'], ['Выбрать. Дважды: все такие на экране', 'Select it. Tap twice for every crew of that type in view']],
    [['Нажать в другое место', 'Tap anywhere else'], ['Послать: идти, атаковать, занять солеварню', 'Send them to go there, attack, or take a saltworks']],
    [['Провести пальцем', 'Drag'], ['Двигать карту. Двумя пальцами менять масштаб', 'Look around. Pinch to zoom']],
    [['Держать и вести', 'Hold, then drag'], ['Обвести отряды рамкой. То же делает «Рамка»', 'Draw a box around crews. The Box button does the same']],
    [['«Путь»', 'Route'], ['Отмечать точки одну за другой', 'Mark points one after another']],
    [['Штаб: вести и отпустить', 'Tools: drag and let go'], ['Навести круг и применить', 'Aim the circle, then use it']],
    [['Держать отряд в списке', 'Hold a plate'], ['Отменить набор и вернуть соль', 'Cancel training for a full refund']],
    [['Держать номер группы', 'Hold a group number'], ['Записать выбранных. Нажать: вызвать', 'Store the selected crews. Tap it to call them back']],
  ],
  keyboard: [
    [['Стрелки или WASD', 'Arrows or WASD'], ['Двигать прицел и карту', 'Move the crosshair and the view']],
    [['Пробел', 'Space'], ['Выбрать или послать. Держать и вести: рамка', 'Select or send. Hold it and move to draw a box']],
    [['Q / Tab / T', 'Q / Tab / T'], ['Все / следующий отряд / все такие же', 'Everyone / next crew / all of this type']],
    [['1–8', '1 to 8'], ['Набрать отряд. С Shift отменить', 'Train a crew. Shift cancels']],
    [['B N M', 'B N M'], ['Орудие, насыпь, мины', 'Gun post, embankment, mines']],
    [['J K L', 'J K L'], ['Ракета, починка, залп', 'Flare, repair, broadside']],
    [['E / U', 'E / U'], ['В бой / путь по точкам', 'Fight along the way / route by points']],
    [['F / R / G', 'F / R / G'], ['Окоп / отход / стой', 'Dig in / fall back / stop']],
    [['Z X C', 'Z X C'], ['Вызвать группу. С Shift записать', 'Call a group. Shift stores it']],
    [['P / V', 'P / V'], ['Пауза для приказов / скорость', 'Pause for orders / speed']],
    [['H / Backspace', 'H / Backspace'], ['К маяку / к последней тревоге', 'To the station / to the last alert']],
    [['+ − / 0 / Esc', '+ − / 0 / Esc'], ['Масштаб / звук / сброс и меню', 'Zoom / sound / clear and menu']],
  ],
};
type Hand = keyof typeof CONTROLS;
type Tab = 'rules' | 'controls' | 'units';

export function Help({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('rules');
  const [hand, setHand] = useState<Hand>(() => (window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'));
  useEscape(onClose);
  return (
    <Dialog label={t('howto')} className="h-full max-h-[calc(var(--u)*360)] max-w-[calc(var(--u)*380)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="big">{t('howto')}</h2>
        <Plate tone="oil" autoFocus onClick={onClose}>
          {t('close')}
        </Plate>
      </div>
      <div className="mb-4 flex flex-wrap gap-1" role="tablist">
        {(
          [
            ['rules', t('tabRules')],
            ['controls', t('tabControls')],
            ['units', t('tabUnits')],
          ] as const
        ).map(([k, name]) => (
          <Plate key={k} role="tab" aria-selected={k === tab} on={k === tab} onClick={() => setTab(k)} className="max-sm:px-3">
            {name}
          </Plate>
        ))}
      </div>
      <div key={tab} className="scroll min-h-0 flex-1 pr-2" role="tabpanel">
        {tab === 'rules' && (
          <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
            {RULES.map((r) => (
              <section key={r.h[1]}>
                <h3 className="text-crim">{tr(r.h)}</h3>
                <p className="copy mt-1">{tr(r.p)}</p>
              </section>
            ))}
          </div>
        )}
        {tab === 'controls' && (
          <>
            <div className="mb-4 flex gap-1" role="tablist">
              {(Object.keys(CONTROLS) as Hand[]).map((k) => (
                <Plate key={k} role="tab" aria-selected={k === hand} on={k === hand} onClick={() => setHand(k)}>
                  {t(k)}
                </Plate>
              ))}
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[calc(var(--u)*118)_1fr] sm:gap-y-3">
              {CONTROLS[hand].map(([k, v]) => (
                <div key={k[1]} className="contents">
                  <dt className="max-sm:mt-1">{tr(k)}</dt>
                  <dd className="copy leading-tight">{tr(v)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {tab === 'units' && (
          <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            {[...ROSTER, ...TOOL_ORDER].map((k) => (
              <Entry
                key={k}
                of={k}
                title={
                  <p className="num">
                    {t('costSalt', about(k).name, about(k).cost)}
                    {k in TOOLS && <span className="key text-hint"> {TOOLS[k as keyof typeof TOOLS].key}</span>}
                  </p>
                }
              />
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
