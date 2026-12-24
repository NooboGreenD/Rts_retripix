/** Every string in both languages: Russian first, English second. */
export type Both = readonly [ru: string, en: string];
export type Lang = 'ru' | 'en';

const T = {
  // Title and menus
  title: ['Малая вода', 'Low Water'],
  tagline: ['Тактика в реальном времени на приливных отмелях', 'Real-time tactics on the tidal flats'],
  campaign: ['Кампания', 'Campaign'],
  skirmish: ['Свободный бой', 'Skirmish'],
  resume: ['Вернуться в бой', 'Return to battle'],
  howto: ['Как играть', 'How to play'],
  soundOn: ['Включить звук', 'Turn sound on'],
  soundOff: ['Выключить звук', 'Turn sound off'],
  musicOn: ['Включить музыку', 'Turn music on'],
  musicOff: ['Выключить музыку', 'Turn music off'],
  download: ['Скачать игру одним файлом', 'Download the game as one file'],
  saveFile: ['Сохранить прогресс в файл', 'Save progress to file'],
  loadFile: ['Загрузить прогресс из файла', 'Load progress from file'],
  fileSaved: ['Прогресс записан в файл', 'Progress written to file'],
  fileLoaded: ['Прогресс загружен', 'Progress loaded'],
  fileBad: ['Не файл сохранения Малой воды', 'Not a Low Water save file'],
  progress: ['Пройдено {0} из {1}. Всего очков {2}', '{0} of {1} won. Total score {2}'],
  close: ['Закрыть', 'Close'],

  // Campaign chart
  toTitle: ['Меню', 'Menu'],
  workshop: ['Мастерская', 'Workshop'],
  totalShort: ['Всего {0}', 'Total {0}'],
  missions: ['Задания', 'Missions'],
  mission: ['Задание {0}', 'Mission {0}'],
  missionAria: ['Задание {0}: {1}', 'Mission {0}: {1}'],
  missionRank: ['Задание {0}: {1}, звание {2}', 'Mission {0}: {1}, rank {2}'],
  missionLocked: ['Задание {0}, закрыто', 'Mission {0}, locked'],
  target: ['Норма {0}', 'Target time {0}'],
  holdFor: ['Выстоять полных вод: {0}', 'Hold for {0} high waters'],
  best: ['Рекорд {0}, звание {1}', 'Best {0}, rank {1}'],
  notWon: ['Ещё не пройдено', 'Not won yet'],
  you: ['Вы', 'You'],
  enemy: ['Враг', 'Enemy'],
  works: ['Солеварня', 'Saltworks'],
  fresh: ['Новое: {0}', 'New: {0}'],
  begin: ['Начать', 'Begin'],
  grade: ['Сложность', 'Difficulty'],
  grade0: ['Лёгкая', 'Easy'],
  grade1: ['Обычная', 'Normal'],
  grade2: ['Трудная', 'Hard'],
  scoreTimes: ['Очки x{0}', 'Score x{0}'],

  // Workshop
  medals: ['Медали: {0} из {1}', 'Medals: {0} of {1} left'],
  medalRule: [
    'За звание S дают 3 медали, за A две, за B и C одну. Победа на трудной сложности добавляет ещё одну. Считается лучший результат в каждом задании.',
    'Rank S earns 3 medals, A earns 2, B and C earn 1. A win on Hard adds one more. Only your best result in each mission counts.',
  ],
  perkBuy: ['Улучшить: {0}, медалей {1}', 'Upgrade {0} for {1} medals'],
  perkMax: ['Готово', 'Done'],
  perkReset: ['Вернуть все медали', 'Take back all medals'],
  perkLevel: ['Ступень {0} из {1}', 'Level {0} of {1}'],

  // Skirmish
  mode: ['Режим', 'Mode'],
  modeBattle: ['Бой', 'Battle'],
  modeSiege: ['Осада', 'Siege'],
  modeBattleNote: ['Найдите и разрушьте насосную врага.', 'Find the enemy pump house and destroy it.'],
  modeSiegeNote: ['Враг высаживается со всех сторон, и каждый раз сильнее. Продержитесь как можно дольше.', 'They land on every side, stronger each time. Last as long as you can.'],
  land: ['Местность', 'Ground'],
  land0: ['Отмели', 'Shoals'],
  land1: ['Дамба', 'Causeway'],
  land2: ['Проток', 'Channel'],
  land3: ['Скалы', 'Rocks'],
  size: ['Размер', 'Size'],
  size0: ['Малая', 'Small'],
  size1: ['Средняя', 'Medium'],
  size2: ['Большая', 'Large'],
  foe: ['Противник', 'Opponent'],
  foe0: ['Штурмовик', 'Assault'],
  foe1: ['Крепость', 'Fortress'],
  foe2: ['Налётчик', 'Raider'],
  foeNote0: ['Рано идёт в атаку танкетками и пехотой.', 'Attacks early with Crawlers and squads.'],
  foeNote1: ['Строит орудия, копит силы и бьёт редко, но тяжело.', 'Builds guns, saves up, then hits hard.'],
  foeNote2: ['Быстрыми отрядами отбивает солеварни.', 'Raids your saltworks with fast crews.'],
  tideSpeed: ['Прилив', 'Tide'],
  tide0: ['Медленный', 'Slow'],
  tide1: ['Обычный', 'Normal'],
  tide2: ['Быстрый', 'Fast'],
  mapNo: ['Карта {0}', 'Map {0}'],
  reroll: ['Другая карта', 'New map'],
  recBattle: ['Лучший бой: {0}', 'Best battle: {0}'],
  recSiege: ['Лучшая осада: {0}', 'Best siege: {0}'],
  noRecord: ['Рекордов пока нет', 'No records yet'],
  duelName: ['{0}, карта {1}', '{0}, map {1}'],
  siegeName: ['Осада, карта {0}', 'Siege, map {0}'],

  // Battle screen
  loading: ['Читаем карту', 'Reading the chart'],
  salt: ['Соль', 'Salt'],
  perSec: ['+{0}/с', '+{0}/s'],
  crews: ['Отряды', 'Crews'],
  score: ['Счёт', 'Score'],
  menuKey: ['Меню (Esc)', 'Menu (Esc)'],
  freezeKey: ['Пауза для приказов (P)', 'Pause and give orders (P)'],
  unfreezeKey: ['Продолжить (P)', 'Resume (P)'],
  speedKey: ['Скорость (V)', 'Speed (V)'],
  frozen: ['Пауза. Приказы можно отдавать', 'Paused. You can still give orders'],
  tideLow: ['Малая вода', 'Low water'],
  tideRising: ['Прилив', 'Rising'],
  tideHigh: ['Полная вода', 'High water'],
  tideFalling: ['Отлив', 'Falling'],
  tideLowNext: ['прилив через {0}', 'rises in {0}'],
  tideRisingNext: ['полная через {0}', 'high in {0}'],
  tideHighNext: ['отлив через {0}', 'falls in {0}'],
  tideFallingNext: ['малая через {0}', 'low in {0}'],
  tideHelp: ['В полную воду ил затоплен. Отряды на нём медленны и уязвимы.', 'Mud floods at high water. Crews on it are slow and exposed.'],
  battlefield: ['Поле боя', 'Battlefield'],
  miniChart: ['Карта боя', 'Chart of the battlefield'],
  station: ['Маяк', 'Station'],
  noneSelected: ['Отряд не выбран', 'No crew selected'],
  tabCrews: ['Отряды', 'Crews'],
  tabTools: ['Штаб', 'Tools'],
  hull: ['Корпус драги', 'Dredger hull'],

  // Orders
  all: ['Все', 'All'],
  box: ['Рамка', 'Box'],
  fight: ['В бой', 'Fight'],
  dig: ['Окоп', 'Dig in'],
  back: ['Отход', 'Back'],
  route: ['Путь', 'Route'],
  stop: ['Стой', 'Stop'],
  groupHas: ['Группа {0}, отрядов: {1}', 'Group {0}: {1} crews'],
  groupStore: ['Записать выбранных в группу {0}', 'Store the selected crews as group {0}'],
  groupSet: ['Группа {0} записана', 'Group {0} set'],
  groupHintTouch: ['Держите кнопку, чтобы записать группу', 'Hold to store the selected crews here'],
  groupHintKeys: ['Shift и клавиша записывают группу', 'Shift and the key stores a group'],
  aimFightKeys: ['В бой: наведите прицел и нажмите пробел', 'Fight: aim, then press Space'],
  aimFight: ['В бой: укажите, куда наступать', 'Fight: pick where to push'],
  aimBox: ['Обведите свои отряды рамкой', 'Drag a box around your crews'],
  aimRoute: ['Путь: отмечайте точки по очереди. Нажмите ещё раз, чтобы закончить', 'Route: mark points in order. Press again to finish'],
  aimGunpost: ['Орудие: сухое место у маяка или солеварни', 'Gun post: dry ground near your station or a saltworks'],
  aimDyke: ['Насыпь: ведите её по илу от сухого берега', 'Embankment: lay it over mud from dry ground'],
  aimMine: ['Мины: на пути врага, рядом со своими', 'Mines: in their path, close to your crews'],
  aimFlare: ['Ракета: укажите, что осветить', 'Flare: pick a spot to light up'],
  aimMend: ['Починка: накройте кругом побитые отряды', 'Repair: cover damaged crews with the circle'],
  aimSalvo: ['Залп: укажите цель, снаряды придут с моря', 'Broadside: pick a target, the shells come from the sea'],
  selectFirst: ['Сначала выберите отряд', 'Select a crew first'],
  gatherHere: ['Новые отряды соберутся здесь', 'New crews will gather here'],
  footOnly: ['Солеварню берёт только пехота', 'Only squads on foot can take a saltworks'],

  // State of the selected crews
  stWet: ['Вброд: медленно и опасно', 'Wading: slow and exposed'],
  stSomeWet: ['Вброд идут: {0}', '{0} wading: slow and exposed'],
  stDug: ['В окопе: урона меньше', 'Dug in: takes less damage'],
  stHidden: ['В камышах: не видны, пока не стреляют', 'Hidden in the reeds until they fire'],
  stReeds: ['В камышах: попасть труднее', 'In the reeds: harder to hit'],
  stHigh: ['На дамбе: сухо, быстро, пушки бьют дальше', 'On the dyke: dry, quick, longer range'],
  stHome: ['Отдых: здесь отряды чинятся', 'Resting: crews mend near home'],
  stAground: ['На мели: ждёт прилива', 'Aground: waiting for the tide'],
  stMending: ['Чинят соседей', 'Mending those nearby'],

  // Messages
  ready: ['Готово: {0}', '{0} ready'],
  cancelled: ['Отменено: {0}. Соль вернулась', '{0} cancelled, salt returned'],
  lost: ['Потеряно: {0}', '{0} lost'],
  promoted: ['Повышение: {0}', '{0} promoted'],
  elite: ['Элита: {0}', '{0} are elite'],
  tideIn: ['Начинается прилив', 'The tide is coming in'],
  tideOut: ['Начинается отлив', 'The tide is going out'],
  dredgerStuck: ['Драга застряла. Бейте сейчас', 'The Dredger is stuck. Hit it now'],
  worksTaken: ['Солеварня наша', 'Saltworks taken'],
  worksLost: ['Солеварня потеряна', 'We lost a saltworks'],
  hqHit: ['Маяк под огнём', 'Your station is under fire'],
  pumpDown: ['Насосная разрушена', 'Pump house destroyed'],
  landN: ['Высадка на севере', 'Landing to the north'],
  landS: ['Высадка на юге', 'Landing to the south'],
  landW: ['Высадка на западе', 'Landing to the west'],
  landE: ['Высадка на востоке', 'Landing to the east'],
  incoming: ['Летят снаряды! Уводите отряды из круга', 'Shells incoming! Get out of the circle'],
  tideHeld: ['Полная вода позади: {0}', 'High waters survived: {0}'],
  saved: ['Бой сохранён', 'Battle saved'],

  // Why not
  noSalt: ['Не хватает соли', 'Not enough salt'],
  noBunks: ['Мест больше нет', 'No bunks left for more crews'],
  queueFull: ['В очереди уже шесть отрядов', 'The station can only queue six'],
  offChart: ['За краем карты', 'Off the chart'],
  notScouted: ['Место не разведано', 'Not scouted yet'],
  blocked: ['Место занято', 'Something is in the way'],
  needDry: ['Нужно сухое место', 'Needs dry ground'],
  tooFar: ['Далеко от маяка и солеварен', 'Too far from your station or saltworks'],
  crewThere: ['Здесь стоит отряд', 'A crew is standing there'],
  tooDeep: ['Слишком глубоко', 'Too deep here'],
  alreadyDry: ['Здесь и так сухо', 'This is dry already'],
  noShore: ['Начинайте от сухого берега', 'Start from dry ground'],
  noCrew: ['Рядом нужен ваш отряд', 'Needs one of your crews close by'],
  noneHurt: ['В круге нет побитых отрядов', 'No damaged crews in the circle'],
  notReady: ['Ещё не готово', 'Not ready yet'],

  // Goals
  goalDestroy: ['Разрушьте насосную', 'Destroy the pump house'],
  goalBoth: ['Разрушьте насосные: {0}\u00a0из\u00a0{1}', 'Destroy the pump houses: {0}\u00a0of\u00a0{1}'],
  goalHold: ['Удержите маяк. Полных вод {0}\u00a0из\u00a0{1}', 'Hold the station. High waters {0}\u00a0of\u00a0{1}'],
  goalSiege: ['Держитесь. Полных вод позади: {0}', 'Hold on. High waters survived: {0}'],
  goalBoss: ['Остановите драгу', 'Stop the Dredger'],
  goalBossStuck: ['Драга застряла. Бейте сейчас', 'The Dredger is stuck. Hit it now'],

  // First mission
  h1mouse: ['Обведите стрелков рамкой, чтобы выбрать их', 'Drag a box around your Rifles to select them'],
  h1touch: ['Нажмите «Все», чтобы выбрать стрелков', 'Tap All to select your Rifles'],
  h1keys: ['Нажмите Q, чтобы выбрать стрелков', 'Press Q to select your Rifles'],
  h2mouse: ['Щёлкните по солеварне с серым флагом на востоке, чтобы занять её', 'Click the saltworks to the east, the one with the grey flag, to take it'],
  h2touch: ['Нажмите на солеварню с серым флагом на востоке, чтобы занять её', 'Tap the saltworks to the east, the one with the grey flag, to take it'],
  h2keys: ['Стрелками подведите прицел к солеварне на востоке и нажмите пробел', 'Move the crosshair with the arrow keys to the saltworks in the east, then press Space'],
  h3mouse: ['Солеварни платят соль. Щёлкните «Стрелки» справа, чтобы набрать ещё', 'Saltworks pay salt. Click Rifles in the sidebar to train more'],
  h3touch: ['Солеварни платят соль. Нажмите на стрелков у карты, чтобы набрать ещё', 'Saltworks pay salt. Tap the Rifles plate by the chart to train more'],
  h3keys: ['Солеварни платят соль. Нажмите 1, чтобы набрать ещё стрелков', 'Saltworks pay salt. Press 1 to train more Rifles'],
  h4dry: ['Ил сухой. Идите на север и бейте по насосной', 'The mud is dry. Cross north now and hit the pump house'],
  h4wet: ['Ил под водой. Дождитесь отлива или идите по дамбе', 'The mud is under water. Wait for the ebb, or use the dyke road'],
  tipTools: ['Новое во вкладке «Штаб»', 'There is something new under Tools'],

  // Pause and debrief
  paused: ['Пауза', 'Paused'],
  resumeGame: ['Продолжить', 'Resume'],
  soundLabelOn: ['Звук есть', 'Sound on'],
  soundLabelOff: ['Звука нет', 'Sound off'],
  musicLabelOn: ['Музыка есть', 'Music on'],
  musicLabelOff: ['Музыки нет', 'Music off'],
  restart: ['Начать заново', 'Restart'],
  saveLeave: ['Сохранить и выйти', 'Save and leave'],
  won: ['Победа', 'Mission won'],
  wonAll: ['Отмели ваши', 'The flats are yours'],
  lostStation: ['Маяк потерян', 'Station lost'],
  siegeOver: ['Осада окончена', 'The siege is over'],
  pBattle: ['Бой', 'Battle'],
  pTime: ['Запас времени', 'Time to spare'],
  pCrews: ['Уцелевшие отряды', 'Crews brought home'],
  pHq: ['Целый маяк', 'Station intact'],
  pTides: ['Полные воды', 'High waters'],
  pMission: ['Трудность задания', 'Harder mission'],
  pGrade: ['Сложность: {0}', 'Difficulty: {0}'],
  firstWin: ['Первая победа здесь', 'First win here'],
  newRecord: ['Новый рекорд. Было {0}', 'New record. It was {0}'],
  oldRecord: ['Ваш рекорд {0}', 'Your best is {0}'],
  earned: ['Медали: +{0}', 'Medals: +{0}'],
  rankAria: ['Звание {0}', 'Rank {0}'],
  playedFor: ['Время {0}. Уничтожено {1}, потеряно {2}, взято солеварен {3}.', '{0} played. {1} destroyed, {2} lost, {3} saltworks taken.'],
  loseWorn: ['Вас измотали. Окапывайтесь у маяка, давайте отрядам чиниться и выходите на ил только посуху.', 'They wore you down. Dig in near the station, let crews mend, and only cross the mud when it is dry.'],
  loseGuard: ['Врагу досталось больше, но маяк пал. Держите дома пару отрядов или орудие.', 'You hit them harder than they hit you, but the station fell. Keep a few crews or a gun post at home.'],
  loseEasier: ['Можно выбрать сложность полегче на карте кампании.', 'You can pick an easier difficulty on the chart.'],
  next: ['Дальше', 'Next mission'],
  toChart: ['К карте', 'Chart'],
  toSetup: ['К настройкам', 'Setup'],
  again: ['Ещё раз', 'Play again'],
  retry: ['Попробовать снова', 'Try again'],

  // Help
  tabRules: ['Правила', 'Rules'],
  tabControls: ['Управление', 'Controls'],
  tabUnits: ['Отряды и штаб', 'Crews and tools'],
  mouse: ['Мышь', 'Mouse'],
  touch: ['Касания', 'Touch'],
  keyboard: ['Клавиши', 'Keyboard'],
  costSalt: ['{0}, {1} соли', '{0}, {1} salt'],
} as const satisfies Record<string, Both>;

export type Key = keyof typeof T;

let lang: Lang = 'ru';
export const getLang = () => lang;
export function setLang(l: Lang) {
  lang = l;
  if (typeof document === 'undefined') return;
  document.documentElement.lang = l;
  document.title = l === 'ru' ? 'Малая вода: тактика на отмелях' : 'Low Water: tidal flats RTS';
}

export const tr = (b: Both) => b[lang === 'ru' ? 0 : 1];
export const t = (k: Key, ...a: (string | number)[]) => tr(T[k]).replace(/\{(\d)\}/g, (_, i) => String(a[+i] ?? ''));

/** 12480 reads as "12 480" in Russian and "12,480" in English. */
export function num(n: number) {
  const s = String(Math.round(n));
  if (lang === 'ru' && s.length < 5) return s;
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'ru' ? '\u00a0' : ',');
}
export const dec = (n: number) => {
  const s = String(Math.round(n * 100) / 100);
  return lang === 'ru' ? s.replace('.', ',') : s;
};

/** Russian needs three plural forms, English two. */
export function many(n: number, ru: readonly [string, string, string], en: readonly [string, string]) {
  if (lang === 'en') return `${num(n)} ${en[n === 1 ? 0 : 1]}`;
  const a = Math.abs(n) % 100;
  const b = a % 10;
  return `${num(n)} ${ru[a > 10 && a < 20 ? 2 : b === 1 ? 0 : b > 1 && b < 5 ? 1 : 2]}`;
}
export const crewsWord = (n: number) => many(n, ['отряд', 'отряда', 'отрядов'], ['crew', 'crews']);
export const tidesWord = (n: number) => many(n, ['полная вода', 'полные воды', 'полных вод'], ['high water', 'high waters']);
