import type { Kind, Tool } from './defs';
import { INK } from './palette';
import { PICTURES, picture, portrait, sheet, sprites } from './sprites';

// Hand-plotted icons. X is the main colour, o a softer second tone.
const ART = {
  advance: ['XX...XX....', '.XX...XX...', '..XX...XX..', '...XX...XX.', '....XX...XX', '...XX...XX.', '..XX...XX..', '.XX...XX...', 'XX...XX....'],
  dig: ['...XXX...', '...X.X...', '....X....', '....X....', '..XXXXX..', '..XXXXX..', '..XXXXX..', '...XXX...', 'oooo.oooo'],
  back: ['...X.....', '..XX.....', '.XXXXXX..', 'XXXXXXXX.', '.XXXXXXXX', '..XX...XX', '...X...XX', '......XXX', '..XXXXXX.', '..XXXXX..'],
  stop: ['..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', 'XXoooooXX', 'XXoooooXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..'],
  all: ['XXX...XXX', 'X.......X', 'X..XXX..X', '...XXX...', '..XXXXX..', '...XXX...', 'X..X.X..X', 'X..X.X..X', 'XXX...XXX'],
  home: ['....X....', '...XXX...', '...o.o...', '..XXXXX..', '...XXX...', '...oXo...', '...XXX...', '..XoooX..', '.XXXXXXX.'],
  box: ['XX.XX.XX.', 'X.......X', '.........', 'X...o...X', 'X..ooo..X', '....o....', 'X.......X', 'X........', '.XX.XX.XX'],
  salt: ['....X....', '...XXX...', '..XXoXX..', '..XoooX..', '.XXXoXXX.', 'XXoXXXoXX', 'XoooXoooX', 'XXoXXXoXX', '.XXXXXXX.'],
  crew: ['...XXX...', '..XXXXX..', '.XXXXXXX.', '...ooo...', '...ooo...', '..XXXXX..', '.XXXXXXX.', '.XXXXXXX.'],
  pause: ['XXX.XXX', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX'],
  play: ['XX......', 'XXXX....', 'XXXXXX..', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXX..', 'XXXX....', 'XX......'],
  sound: ['....X....', '...XX..X.', 'XXXXX.X.X', 'XXXXX.X.X', 'XXXXX.X.X', 'XXXXX.X.X', 'XXXXX.X.X', '...XX..X.', '....X....'],
  mute: ['....X....', '...XX....', 'XXXXX.X.X', 'XXXXX.XXX', 'XXXXX..X.', 'XXXXX.XXX', 'XXXXX.X.X', '...XX....', '....X....'],
  music: ['...XXXXXX', '...XXXXXX', '...X....X', '...X....X', '...X....X', '.XXX..XXX', 'XXXX.XXXX', 'XXXX.XXXX', '.XX...XX.'],
  tideUp: ['...X...', '..XXX..', '.XXXXX.', 'XXXXXXX', '...X...', '...X...'],
  tideDown: ['...X...', '...X...', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  lock: ['..XXXX..', '.XX..XX.', '.X....X.', 'XXXXXXXX', 'XXXooXXX', 'XXXooXXX', 'XXXXXXXX', 'XXXXXXXX'],
  close: ['XX...XX', 'XXX.XXX', '.XXXXX.', '..XXX..', '.XXXXX.', 'XXX.XXX', 'XX...XX'],
  help: ['.XXXX.', 'XX..XX', '....XX', '...XX.', '..XX..', '..XX..', '......', '..XX..', '..XX..'],
  route: ['......XX.', '......XXX', '......XX.', '......X..', '..oo..X..', '.o..o.o..', '.o...o...', 'XX.......', 'XX.......'],
  fast: ['X...X....', 'XX..XX...', 'XXX.XXX..', 'XXXXXXXX.', 'XXXXXXXXX', 'XXXXXXXX.', 'XXX.XXX..', 'XX..XX...', 'X...X....'],
  menu: ['XXXXXXXXX', 'XXXXXXXXX', '.........', 'XXXXXXXXX', 'XXXXXXXXX', '.........', 'XXXXXXXXX', 'XXXXXXXXX'],
  medal: ['XX.....XX', 'XXX...XXX', '.XXX.XXX.', '..XXXXX..', '...ooo...', '..ooooo..', '.oo...oo.', '.oo...oo.', '.oo...oo.', '..ooooo..', '...ooo...'],
  dice: ['.XXXXXXXXX.', 'XX.......XX', 'X.XX...XX.X', 'X.XX...XX.X', 'X.........X', 'X...XXX...X', 'X.........X', 'X.XX...XX.X', 'X.XX...XX.X', 'XX.......XX', '.XXXXXXXXX.'],
  down: ['...XXX...', '...XXX...', '...XXX...', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....', 'X.......X', 'X.......X', 'XXXXXXXXX'],
  up: ['....X....', '...XXX...', '..XXXXX..', '.XXXXXXX.', '...XXX...', '...XXX...', '...XXX...', 'X.......X', 'X.......X', 'XXXXXXXXX'],
  save: ['XXXXXXXXX', 'X..XXX..X', 'X..XXX..X', 'X..XXX..X', 'XoooooooX', 'XoooooooX', 'XoooooooX', 'XoooooooX', 'XXXXXXXXX'],
  guns: ['............', 'XXXXXXXXXXXX', 'ooXXXXXXXXXX', 'ooXXXX......', '.XXXXX......', '.XX.X.......', '.XX.........'],
  armor: ['XXXXXXXXX', 'XoooXoooX', 'XoooXoooX', 'XoooXoooX', 'XXXXXXXXX', 'XoooXoooX', '.XooXooX.', '..XoXoX..', '...XXX...'],
  boots: ['.XXXX....', '.XXXX....', '.XXXX....', '.oooo....', '.XXXX....', '.XXXXX...', '.XXXXXXX.', '.XXXXXXXX', '.oooooooo'],
  kitchen: ['...o..o..', '..o..o...', '...o..o..', '.........', 'XXXXXXXXX', '.XXXXXXX.', '.XXXXXXX.', '.XXXXXXX.', '..XXXXX..'],
  glass: ['........XX', '......XXXX', '....XXXXX.', '...oXXX...', '..ooo.....', '.XXo......', 'XXX.......', 'XX........'],
  yard: ['..XXXXX..', '.X..o..X.', 'X...o...X', 'X...o...X', 'X...ooo.X', 'X.......X', 'X.......X', '.X.....X.', '..XXXXX..'],
  stores: ['...XXX...', '....X....', '...XXX...', '..XXXXX..', '.XXXoXXX.', 'XXXoooXXX', 'XXXXoXXXX', 'XXXXXXXXX', '.XXXXXXX.'],
  tick: ['.......XX', '......XXX', '.....XXX.', 'XX..XXX..', 'XXXXXX...', '.XXXX....', '..XX.....'],
} as const;
export type IconName = keyof typeof ART;

const cache = new Map<string, { url: string; w: number; h: number }>();

export function icon(name: IconName, col = INK, soft = '#8a7d66') {
  const key = `${name}|${col}|${soft}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rows = ART[name] as readonly string[];
  const w = rows[0].length;
  const h = rows.length;
  const c = sheet(w, h);
  const g = c.getContext('2d')!;
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      if (r[x] === '.') continue;
      g.fillStyle = r[x] === 'X' ? col : soft;
      g.fillRect(x, y, 1, 1);
    }
  });
  const out = { url: c.toDataURL(), w, h };
  cache.set(key, out);
  return out;
}

export function unitArt(kind: Kind, side: 0 | 1 = 0) {
  const key = `unit|${kind}|${side}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const big = kind === 'dredger' ? [92, 72] : kind === 'hq' ? [56, 86] : kind === 'works' ? [38, 54] : [34, 27];
  // The boat is longer than a plate, so it gets a drawing of its own.
  const boat = kind === 'gunboat' ? picture(PICTURES.gunboat) : null;
  const c = boat ? boat.c : portrait(kind, side, big[0], big[1]);
  const out = { url: c.toDataURL(), w: c.width, h: c.height };
  cache.set(key, out);
  return out;
}

/** Pictures for the tools tab. */
export function toolArt(tool: Tool) {
  if (tool === 'gunpost') return unitArt('gunpost');
  const key = `tool|${tool}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = tool === 'dyke' || tool === 'mine' ? sprites().plates[tool] : picture(PICTURES[tool]);
  const out = { url: s.c.toDataURL(), w: s.w, h: s.h };
  cache.set(key, out);
  return out;
}

const CURSORS = {
  point: { hot: [0, 0], rows: ['X......', 'XX.....', 'XoX....', 'XooX...', 'XoooX..', 'XooooX.', 'XoooooX', 'XooXXXX', 'XoXoX..', 'XX.XoX.', '....XX.'] },
  pick: { hot: [6, 6], rows: ['XXXX.....XXXX', 'XooX.....XooX', 'XoXX.....XXoX', 'XXX.......XXX', '.............', '.............', '......o......', '.............', '.............', 'XXX.......XXX', 'XoXX.....XXoX', 'XooX.....XooX', 'XXXX.....XXXX'] },
  go: { hot: [6, 6], rows: ['.....XXX.....', '....XoooX....', '.....XoX.....', '......X......', '.X.........X.', 'XoX.......XoX', 'XooX..o..XooX', 'XoX.......XoX', '.X.........X.', '......X......', '.....XoX.....', '....XoooX....', '.....XXX.....'] },
  hit: { hot: [6, 6], rows: ['.....XXX.....', '...XXrrrXX...', '..XrrXrXrrX..', '.XrXXXrXXXrX.', '.XrX.XrX.XrX.', 'XrXXXXXXXXXrX', 'XrrrrX.XrrrrX', 'XrXXXXXXXXXrX', '.XrX.XrX.XrX.', '.XrXXXrXXXrX.', '..XrrXrXrrX..', '...XXrrrXX...', '.....XXX.....'] },
  take: { hot: [2, 11], rows: ['XXXXXXXXX..', 'XoyyyyyyyX.', 'XoyyyyyyX..', 'XoyyyyyX...', 'XoyyyyyyX..', 'XoyyyyyyyX.', 'XoXXXXXXX..', 'XoX........', 'XoX........', 'XoX........', 'XoX........', 'XXX........'] },
  aim: { hot: [7, 7], rows: ['......XXX......', '......XoX......', '......XoX......', '......XoX......', '......XXX......', '...............', 'XXXXX.....XXXXX', 'XoooX..o..XoooX', 'XXXXX.....XXXXX', '...............', '......XXX......', '......XoX......', '......XoX......', '......XoX......', '......XXX......'] },
  no: { hot: [5, 5], rows: ['...XXXXX...', '.XXrrrrrXX.', '.XrrXXXrrX.', 'XrrrrX.XrrX', 'XrXXrrX.XrX', 'XrX.XrrXXrX', 'XrrX.XrrrrX', '.XrrXXXrrX.', '.XXrrrrrXX.', '...XXXXX...'] },
};
export type CursorName = keyof typeof CURSORS;

const cursorCache = new Map<string, string>();
export function cursor(name: CursorName) {
  const hit = cursorCache.get(name);
  if (hit) return hit;
  const { rows, hot } = CURSORS[name];
  const s = 2;
  const c = sheet(rows[0].length * s, rows.length * s);
  const g = c.getContext('2d')!;
  const ink: Record<string, string> = { X: INK, o: '#f6efcf', r: '#e25669', y: '#f8cf4e' };
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      if (r[x] === '.') continue;
      g.fillStyle = ink[r[x]];
      g.fillRect(x * s, y * s, s, s);
    }
  });
  const css = `url(${c.toDataURL()}) ${hot[0] * s} ${hot[1] * s}, ${name === 'no' ? 'not-allowed' : name === 'point' ? 'default' : 'crosshair'}`;
  cursorCache.set(name, css);
  return css;
}
