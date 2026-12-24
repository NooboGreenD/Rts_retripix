import type { Both } from '../i18n';

/** 0 is the player, 1 the enemy, 2 unclaimed. */
export type Side = 0 | 1 | 2;

export type Kind =
  | 'rifles'
  | 'harpoons'
  | 'sappers'
  | 'skimmer'
  | 'crawler'
  | 'mortar'
  | 'strider'
  | 'gunboat'
  | 'dredger'
  | 'gunpost'
  | 'hq'
  | 'works';

export type Armor = 'soft' | 'light' | 'heavy' | 'wall';
export type Shot = 'bullet' | 'shell' | 'harpoon' | 'mortar';

export interface Weapon {
  shot: Shot;
  dmg: number;
  /** Seconds between shots. */
  reload: number;
  /** Tiles. */
  range: number;
  min?: number;
  /** Blast radius in tiles. */
  splash?: number;
  /** Pixels per second. Bullets land instantly. */
  speed?: number;
  vs: Record<Armor, number>;
}

export interface Def {
  name: Both;
  blurb: Both;
  cost: number;
  /** Seconds to train or build. */
  time: number;
  hp: number;
  /** Pixels per second on open sand. */
  speed: number;
  /** Radians per second. */
  turn: number;
  /** Body radius in pixels. */
  r: number;
  /** Tiles. */
  sight: number;
  armor: Armor;
  weapon?: Weapon;
  /** Number of men. Foot squads capture and hide in reeds. */
  men?: number;
  /** Crosses deep water and ignores the tide. */
  amph?: boolean;
  /** Tall enough to ignore the tide, but not deep water. */
  stilts?: boolean;
  /** Only moves where there is water under it. */
  boat?: boolean;
  /** Hull points per second given back to a neighbour. */
  mends?: { soft: number; hard: number };
  /** Can fire on the move. */
  turret?: boolean;
  building?: boolean;
  /** Footprint in tiles. */
  size?: number;
  points: number;
}

export const DEFS: Record<Kind, Def> = {
  rifles: {
    name: ['Стрелки', 'Rifles'],
    blurb: ['Дешёвый отряд. Берёт солеварни, прячется в камышах.', 'Cheap squad. Takes saltworks and hides in reeds.'],
    cost: 50,
    time: 5,
    hp: 68,
    speed: 27,
    turn: 20,
    r: 7.5,
    sight: 6,
    armor: 'soft',
    men: 4,
    points: 40,
    weapon: { shot: 'bullet', dmg: 6.6, reload: 0.85, range: 4.6, vs: { soft: 1, light: 0.6, heavy: 0.2, wall: 0.42 } },
  },
  harpoons: {
    name: ['Гарпуны', 'Harpoons'],
    blurb: ['Пробивают броню. Слабы против пехоты.', 'Breaks armour. Weak against other squads.'],
    cost: 75,
    time: 7,
    hp: 60,
    speed: 25,
    turn: 20,
    r: 7.5,
    sight: 6,
    armor: 'soft',
    men: 3,
    points: 60,
    weapon: { shot: 'harpoon', dmg: 36, reload: 2.5, range: 5.7, speed: 250, vs: { soft: 0.3, light: 1.15, heavy: 1.7, wall: 0.75 } },
  },
  sappers: {
    name: ['Сапёры', 'Sappers'],
    blurb: ['Чинят технику и лечат пехоту рядом. Почти не стреляют.', 'Mend vehicles and squads close by. Barely armed.'],
    cost: 70,
    time: 7,
    hp: 58,
    speed: 27,
    turn: 20,
    r: 7,
    sight: 5.5,
    armor: 'soft',
    men: 3,
    mends: { soft: 4.5, hard: 10 },
    points: 60,
    weapon: { shot: 'bullet', dmg: 4, reload: 1, range: 3.4, vs: { soft: 1, light: 0.5, heavy: 0.2, wall: 0.3 } },
  },
  skimmer: {
    name: ['Глиссер', 'Skimmer'],
    blurb: ['Быстрый и лёгкий. Идёт по любой воде.', 'Fast and light. Crosses any water at any tide.'],
    cost: 110,
    time: 8,
    hp: 92,
    speed: 58,
    turn: 4.2,
    r: 7,
    sight: 8,
    armor: 'light',
    amph: true,
    turret: true,
    points: 90,
    weapon: { shot: 'bullet', dmg: 7.5, reload: 0.42, range: 4.4, vs: { soft: 0.9, light: 1, heavy: 0.25, wall: 0.35 } },
  },
  crawler: {
    name: ['Танкетка', 'Crawler'],
    blurb: ['Пушка на гусеницах. Крепкая, но вязнет в прилив.', 'Tracked gun. Tough, but bogs down at high water.'],
    cost: 160,
    time: 11,
    hp: 200,
    speed: 29,
    turn: 2.8,
    r: 8,
    sight: 6.5,
    armor: 'heavy',
    turret: true,
    points: 140,
    weapon: { shot: 'shell', dmg: 31, reload: 1.9, range: 5.4, speed: 300, splash: 0.6, vs: { soft: 0.42, light: 1.1, heavy: 1, wall: 0.95 } },
  },
  mortar: {
    name: ['Мортира', 'Mortar'],
    blurb: ['Бьёт дальше орудий. Беспомощна вблизи.', 'Outranges gun posts. Helpless up close.'],
    cost: 150,
    time: 11,
    hp: 85,
    speed: 23,
    turn: 2.4,
    r: 8,
    sight: 6,
    armor: 'light',
    points: 150,
    weapon: { shot: 'mortar', dmg: 52, reload: 4, range: 9.5, min: 4, splash: 1.4, speed: 130, vs: { soft: 1, light: 0.65, heavy: 0.55, wall: 1.5 } },
  },
  strider: {
    name: ['Шагоход', 'Strider'],
    blurb: ['Тяжёлая машина на ногах. Прилив ей не мешает.', 'Heavy walker. Wades straight through the tide.'],
    cost: 350,
    time: 19,
    hp: 440,
    speed: 25,
    turn: 2.2,
    r: 10,
    sight: 8,
    armor: 'heavy',
    stilts: true,
    turret: true,
    points: 320,
    weapon: { shot: 'shell', dmg: 34, reload: 1.15, range: 6, speed: 330, splash: 0.7, vs: { soft: 0.48, light: 1.1, heavy: 1, wall: 1 } },
  },
  gunboat: {
    name: ['Канонерка', 'Gunboat'],
    blurb: ['Тяжёлая пушка на воде. В отлив может сесть на мель.', 'Heavy gun afloat. The ebb can leave it aground.'],
    cost: 230,
    time: 14,
    hp: 260,
    speed: 32,
    turn: 1.6,
    r: 10,
    sight: 8,
    armor: 'heavy',
    boat: true,
    turret: true,
    points: 220,
    weapon: { shot: 'shell', dmg: 44, reload: 2, range: 6.6, speed: 300, splash: 1, vs: { soft: 0.7, light: 1, heavy: 0.9, wall: 1 } },
  },
  dredger: {
    name: ['Драга', 'Dredger'],
    blurb: ['Машина на гусеницах, которая пожирает море.', 'A sea-eating machine on tracks.'],
    cost: 0,
    time: 0,
    hp: 19000,
    speed: 3.7,
    turn: 0.5,
    r: 24,
    sight: 9,
    armor: 'heavy',
    stilts: true,
    turret: true,
    points: 3000,
    weapon: { shot: 'shell', dmg: 40, reload: 1.8, range: 6.4, speed: 280, splash: 1.1, vs: { soft: 0.6, light: 0.9, heavy: 1, wall: 1.6 } },
  },
  gunpost: {
    name: ['Орудие', 'Gun post'],
    blurb: ['Неподвижная пушка. Ставьте у маяка или солеварни.', 'Fixed gun. Place it near your station or saltworks.'],
    cost: 120,
    time: 7,
    hp: 270,
    speed: 0,
    turn: 0,
    r: 8,
    sight: 7,
    armor: 'wall',
    building: true,
    size: 1,
    turret: true,
    points: 150,
    weapon: { shot: 'shell', dmg: 24, reload: 1.2, range: 6.4, speed: 320, splash: 0.5, vs: { soft: 0.8, light: 1.1, heavy: 0.95, wall: 1 } },
  },
  hq: {
    name: ['Маяк', 'Station'],
    blurb: ['Здесь набирают отряды. Без маяка бой проигран.', 'Trains your crews. Lose it and the mission is lost.'],
    cost: 0,
    time: 0,
    hp: 4000,
    speed: 0,
    turn: 0,
    r: 23,
    sight: 8,
    armor: 'wall',
    building: true,
    size: 3,
    points: 500,
  },
  works: {
    name: ['Солеварня', 'Saltworks'],
    blurb: ['Платит соль хозяину. Рядом с ней отряды чинятся.', 'Pays salt to whoever holds it. Mends crews close by.'],
    cost: 0,
    time: 0,
    hp: 1,
    speed: 0,
    turn: 0,
    r: 15,
    sight: 6,
    armor: 'wall',
    building: true,
    size: 2,
    points: 100,
  },
};

/** Every crew the player can train. The position is also its number key. */
export const ROSTER: Kind[] = ['rifles', 'harpoons', 'sappers', 'skimmer', 'crawler', 'mortar', 'strider', 'gunboat'];

/** Things the player places on the map: three to build, three to call in. */
export type Power = 'flare' | 'mend' | 'salvo';
export type Tool = 'gunpost' | 'dyke' | 'mine' | Power;
export interface ToolDef {
  name: Both;
  blurb: Both;
  cost: number;
  /** Seconds to build, or before it can be called again. */
  time: number;
  /** Radius in tiles, for things that act on an area. */
  r: number;
  key: string;
  power: boolean;
}
export const TOOLS: Record<Tool, ToolDef> = {
  gunpost: { name: DEFS.gunpost.name, blurb: DEFS.gunpost.blurb, cost: 120, time: 7, r: 0, key: 'B', power: false },
  dyke: {
    name: ['Насыпь', 'Embankment'],
    blurb: ['Сухая дорога по илу. Начинайте от берега, рядом нужен отряд.', 'Dry road over mud. Start at the shore with a crew close by.'],
    cost: 20,
    time: 4,
    r: 0,
    key: 'N',
    power: false,
  },
  mine: {
    name: ['Мины', 'Mines'],
    blurb: ['Взрываются под врагом. Глиссеры и лодки проходят над ними.', 'Go off under enemy crews. Skimmers and boats pass over.'],
    cost: 25,
    time: 2,
    r: 1.7,
    key: 'M',
    power: false,
  },
  flare: {
    name: ['Ракета', 'Flare'],
    blurb: ['Освещает место на 14 секунд и видит тех, кто в камышах.', 'Lights a spot for 14 seconds and finds crews in reeds.'],
    cost: 25,
    time: 20,
    r: 6,
    key: 'J',
    power: true,
  },
  mend: {
    name: ['Починка', 'Repair'],
    blurb: ['Сразу возвращает отрядам в круге треть прочности.', 'Gives crews in the circle a third of their hull back at once.'],
    cost: 70,
    time: 50,
    r: 3.2,
    key: 'K',
    power: true,
  },
  salvo: {
    name: ['Залп', 'Broadside'],
    blurb: ['Семь снарядов с моря. Летят полторы секунды.', 'Seven shells from the sea. They take a moment to land.'],
    cost: 140,
    time: 75,
    r: 2.4,
    key: 'L',
    power: true,
  },
};
export const TOOL_ORDER: Tool[] = ['gunpost', 'dyke', 'mine', 'flare', 'mend', 'salvo'];
export const FLARE_TIME = 14;

/** Upgrades bought with campaign medals. */
export type Perk = 'guns' | 'armor' | 'boots' | 'salt' | 'kitchen' | 'glass' | 'yard' | 'stores';
export type Perks = Record<Perk, number>;
export const NO_PERKS: Perks = { guns: 0, armor: 0, boots: 0, salt: 0, kitchen: 0, glass: 0, yard: 0, stores: 0 };
export const PERK_ORDER: Perk[] = ['guns', 'armor', 'salt', 'stores', 'boots', 'kitchen', 'yard', 'glass'];
export const PERKS: Record<Perk, { name: Both; blurb: Both; max: number }> = {
  guns: { name: ['Нарезные стволы', 'Rifled barrels'], blurb: ['Отряды и орудия бьют на 7% сильнее', 'Crews and gun posts hit 7% harder'], max: 3 },
  armor: { name: ['Клёпаная броня', 'Riveted plate'], blurb: ['У отрядов на 7% больше прочности', 'Crews have 7% more hull'], max: 3 },
  salt: { name: ['Вторая выпарка', 'Second boiling'], blurb: ['Солеварни платят на 10% больше', 'Saltworks pay 10% more'], max: 3 },
  stores: { name: ['Запас соли', 'Full stores'], blurb: ['Ещё 60 соли в начале боя', '60 more salt at the start'], max: 3 },
  boots: { name: ['Болотные сапоги', 'Mud boots'], blurb: ['Вброд быстрее, урона в воде меньше', 'Wade faster and take less damage in water'], max: 2 },
  kitchen: { name: ['Полевая кухня', 'Field kitchen'], blurb: ['У маяка и солеварен чинятся быстрее и дальше от них', 'Mending near home is quicker and reaches further'], max: 2 },
  yard: { name: ['Две смены', 'Double shift'], blurb: ['Отряды готовятся на 10% быстрее', 'Crews train 10% faster'], max: 2 },
  glass: { name: ['Подзорные трубы', 'Spyglasses'], blurb: ['Все видят на клетку дальше', 'Everyone sees one tile further'], max: 1 },
};
/** Medals for the next level: one, then two, then three. */
export const perkCost = (level: number) => level + 1;

export type Grade = 0 | 1 | 2;
export interface GradeDef {
  income: number;
  salt: number;
  /** Starting force, attack size and headcount. */
  army: number;
  hq: number;
  hp: number;
  first: number;
  every: number;
  smart: number;
  score: number;
}
export const GRADES: Record<Grade, GradeDef> = {
  0: { income: 0.72, salt: 0.6, army: 0.72, hq: 0.85, hp: 0.92, first: 1.3, every: 1.2, smart: -1, score: 0.7 },
  1: { income: 1, salt: 1, army: 1, hq: 1, hp: 1, first: 1, every: 1, smart: 0, score: 1 },
  2: { income: 1.22, salt: 1.4, army: 1.18, hq: 1.15, hp: 1.06, first: 0.9, every: 0.92, smart: 1, score: 1.5 },
};

export const CREW_CAP = 24;
export const BASE_INCOME = 3;
export const WORKS_INCOME = 2;
