// One palette for the whole game. Every ramp runs dark to light.

export const INK = '#17131d';

export const RAMP = {
  player: ['#5e3512', '#a5631a', '#e0a02a', '#f8cf4e', '#fff1ac'],
  enemy: ['#3c0f2b', '#781a44', '#b82c50', '#e25669', '#f9a49b'],
  neutral: ['#3a3a40', '#5d5c60', '#86837f', '#b0ab9f', '#d9d3c0'],
  steel: ['#23242c', '#3d4049', '#5e636b', '#8b9194', '#bfc4bd'],
  track: ['#141218', '#221f27', '#342f37', '#4c444c', '#675d60'],
  wood: ['#2e1d1b', '#4b3027', '#6e4a35', '#956b48', '#bb9164'],
  brick: ['#3b1a1f', '#61292b', '#8a4034', '#ae5b42', '#ce7f59'],
  plaster: ['#6d665f', '#989080', '#c5bba1', '#e7ddbe', '#fcf6dd'],
  slate: ['#1f2633', '#303b4a', '#475567', '#667688', '#8f9fa8'],
  stone: ['#36343b', '#524f55', '#746f70', '#99948c', '#beb8a9'],
  glass: ['#1c3442', '#2f5a68', '#4f8a90', '#8fc4b9', '#e2f3da'],
  lamp: ['#8a4a18', '#d98a24', '#ffd257', '#fff0a8', '#ffffff'],
  salt: ['#8b9098', '#b5babb', '#dadcd5', '#f3f3e9', '#ffffff'],
  bags: ['#4e4132', '#76634b', '#9d8764', '#c0aa80', '#dccaa1'],
  turf: ['#2d4030', '#3c5636', '#506f3d', '#688747', '#849e54'],
  road: ['#594f48', '#70645a', '#897c6c', '#a29581', '#baad96'],
  rust: ['#3d2119', '#6b3a22', '#98562c', '#c27a3c', '#e0a35c'],
} as const;
export type Mat = keyof typeof RAMP;

export const GROUND = {
  mud: ['#3a3138', '#4a3f44', '#5d4f4f', '#71605b', '#867266', '#9c8773'],
  sand: ['#897156', '#a28965', '#b89e76', '#ccb489', '#dcc89e', '#ebdcb7'],
  reeds: ['#2f3b2d', '#3f4f34', '#53663c', '#6b7c45', '#879152', '#a6a867'],
  dyke: ['#2d4030', '#3c5636', '#506f3d', '#688747', '#849e54', '#a5b769'],
  road: ['#594f48', '#70645a', '#897c6c', '#a29581', '#baad96', '#d0c5ac'],
  rock: ['#2f2d35', '#45434a', '#5f5b60', '#7d7876', '#9d988f', '#bdb7a9'],
} as const;

/** Deepest water first, foam last. */
export const WATER = ['#17293b', '#1c3749', '#254a5a', '#33626c', '#4a807f', '#729f92', '#b3cdb8', '#eaf1dc'];

export const CHART = {
  deep: '#d5dccb',
  shoal: '#a5c6c4',
  dry: '#aeb884',
  land: '#dcc27c',
  high: '#cfae66',
  line: '#6d6a57',
  ink: '#2b3947',
  note: '#b0336a',
};

export const FIRE = ['#fffbe0', '#ffe07a', '#ffab35', '#e8632a', '#a2352a', '#4a2a30', '#332a33'];

/** Pack #rrggbb into the ABGR word an ImageData buffer expects. */
export function u32(hex: string, a = 255) {
  const n = parseInt(hex.slice(1), 16);
  return ((a << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
}

/** Per-channel average of two packed colours. */
export const mix32 = (a: number, b: number) => ((((a ^ b) & 0xfefefefe) >>> 1) + (a & b)) >>> 0;
