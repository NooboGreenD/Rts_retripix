import { headingFrame, sprites } from '../game/sprites';
import { HIGH, LOW, Mat, TILE, Terrain } from '../game/terrain';
import { TAU, clamp, fbm, noise, smooth } from '../game/util';
import { View } from '../game/view';

// Two cells thick, so there is room for a road along the top of each letter.
const LETTERS: Record<string, string[]> = {
  L: ['XX.....', 'XX.....', 'XX.....', 'XX.....', 'XX.....', 'XX.....', 'XX.....', 'XXXXXXX', 'XXXXXXX'],
  O: ['.XXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XXXXXXX', '.XXXXX.'],
  W: ['XX....XX', 'XX....XX', 'XX....XX', 'XX.XX.XX', 'XX.XX.XX', 'XX.XX.XX', 'XXXXXXXX', 'XXXXXXXX', '.XX..XX.'],
  A: ['.XXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XXXXXXX', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XX...XX'],
  T: ['XXXXXXXX', 'XXXXXXXX', '...XX...', '...XX...', '...XX...', '...XX...', '...XX...', '...XX...', '...XX...'],
  E: ['XXXXXX', 'XXXXXX', 'XX....', 'XXXXX.', 'XXXXX.', 'XX....', 'XX....', 'XXXXXX', 'XXXXXX'],
  М: ['XX....XX', 'XXX..XXX', 'XXXXXXXX', 'XXXXXXXX', 'XX.XX.XX', 'XX....XX', 'XX....XX', 'XX....XX', 'XX....XX'],
  А: ['.XXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XXXXXXX', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XX...XX'],
  Л: ['..XXXXX', '.XXXXXX', '.XX..XX', '.XX..XX', '.XX..XX', '.XX..XX', '.XX..XX', 'XXX..XX', 'XX...XX'],
  Я: ['.XXXXXX', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XXXXXXX', '.XXXXXX', '.XXX.XX', 'XXX..XX', 'XX...XX'],
  В: ['XXXXXX.', 'XXXXXXX', 'XX...XX', 'XXXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XXXXXXX', 'XXXXXX.'],
  О: ['.XXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XXXXXXX', '.XXXXX.'],
  Д: ['..XXXXX.', '..XXXXX.', '..XX.XX.', '..XX.XX.', '..XX.XX.', '.XXX.XX.', 'XXXXXXXX', 'XXXXXXXX', 'XX....XX'],
  R: ['XXXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XXXXXXX', 'XXXXXX.', 'XX.XXX.', 'XX..XXX', 'XX...XX'],
};

const measure = (s: string) => [...s].reduce((n, c) => n + (c === ' ' ? 3 : LETTERS[c][0].length + 1), -1);

interface Boat {
  x: number;
  y: number;
  a: number;
  side: 0 | 1;
  v: number;
}

/**
 * The title is not drawn over the flats, it is part of them: each letter is a
 * dyke in the height map, and the tide runs in and out around it.
 */
export class TitleScene {
  private view: View;
  private host: HTMLElement;
  private canvas: HTMLCanvasElement;
  private terrain!: Terrain;
  private raf = 0;
  private last = 0;
  private t = 3.2;
  private boats: Boat[] = [];
  private ro: ResizeObserver;
  private calm: boolean;
  private size = '';

  private words: string[];

  constructor(canvas: HTMLCanvasElement, host: HTMLElement, calm: boolean, words: string[]) {
    this.words = words;
    this.canvas = canvas;
    this.host = host;
    this.calm = calm;
    this.view = new View(canvas);
    this.view.calm = calm;
    this.build();
    this.ro = new ResizeObserver(() => this.build());
    this.ro.observe(host);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
  }

  private build() {
    const r = this.host.getBoundingClientRect();
    const scale = clamp(Math.floor(Math.min(r.width / 400, r.height / 230)), 2, 5);
    const w = Math.ceil(r.width / scale);
    const h = Math.ceil(r.height / scale);
    if (this.size === `${w}x${h}`) return;
    this.size = `${w}x${h}`;
    this.view.resize(w, h);
    this.canvas.style.width = `${w * scale}px`;
    this.canvas.style.height = `${h * scale}px`;

    const tall = w < h;
    const lines = tall ? this.words : [this.words.join(' ')];
    const mask = new Float32Array(w * h);
    let y = Math.round(h * (tall ? 0.13 : 0.17));
    const room = Math.min(w - 18, tall ? 230 : 470);
    let cellMin = 99;
    for (const line of lines) {
      const cells = measure(line);
      const cell = Math.max(3, Math.floor(Math.min(room / cells, h / (tall ? 34 : 26))));
      cellMin = Math.min(cellMin, cell);
      let x = Math.round((w - cells * cell) / 2);
      for (const c of line) {
        if (c === ' ') {
          x += cell * 3;
          continue;
        }
        const art = LETTERS[c];
        for (let j = 0; j < 9 * cell; j++)
          for (let i = 0; i < art[0].length * cell; i++) {
            if (art[Math.floor(j / cell)][Math.floor(i / cell)] === 'X' && x + i >= 0 && x + i < w && y + j < h) mask[(y + j) * w + x + i] = 1;
          }
        x += (art[0].length + 1) * cell;
      }
      y += cell * 9 + Math.round(cell * 1.6);
    }
    const soft = blur(blur(mask, w, h, Math.max(1, Math.round(cellMin * 0.34))), w, h, 1);

    const t = new Terrain(Math.ceil(w / TILE) + 1, Math.ceil(h / TILE) + 1);
    t.fill((px, py, out) => {
      // Mud that falls away to open water at the foot of the screen.
      const v = py / h;
      let g = 118 - smooth(clamp((v - 0.5) / 0.5, 0, 1)) * 84 + (fbm(px / 34, py / 26, 5) - 0.5) * 62;
      const bend = (noise(px / 19, py / 19, 14) - 0.5) * 0.95;
      const ridge = 1 - Math.abs(noise(px / 44 + bend, py / 36 - bend, 12) * 2 - 1);
      if (ridge > 0.88 && g > 62) g -= (ridge - 0.88) * 300;
      g = Math.min(g, 128);
      const m = px < w && py < h ? soft[py * w + px] : 0;
      if (m > 0.02) g = g + (222 - g) * smooth(clamp(m * 1.25, 0, 1));
      out.h = g;
      out.m = m > 0.32 ? Mat.Dyke : g > 124 && noise(px / 20, py / 20, 30) > 0.55 ? Mat.Reeds : Mat.Flat;
    });
    t.paint(77, 1.1);
    this.terrain = t;
    this.view.open(t);
    this.boats = [
      { x: w * 0.12, y: h * 0.86, a: 0.1, side: 0, v: 24 },
      { x: w * 0.03, y: h * 0.91, a: 0.05, side: 0, v: 22 },
      { x: w * 0.9, y: h * 0.8, a: 3, side: 1, v: 19 },
    ];
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.calm) this.t += dt;
    const { view, terrain: t } = this;
    const k = (Math.sin((this.t / 17) * TAU - 1.2) * 1.25 + 1) / 2;
    const level = LOW + (HIGH - LOW) * smooth(clamp(k, 0, 1));
    view.tickWater(level, dt * 1.6);
    view.paintGround(t, level, 0, 0);
    const S = sprites();
    const g = view.g;
    for (const b of this.boats) {
      if (!this.calm) {
        b.a += Math.sin(this.t * 0.6 + b.v) * dt * 0.22;
        b.x += Math.cos(b.a) * b.v * dt;
        b.y += Math.sin(b.a) * b.v * dt * 0.6;
        if (b.x > view.w + 30) b.x = -26;
        if (b.x < -30) b.x = view.w + 26;
        b.y = clamp(b.y, view.h * 0.76, view.h * 0.95);
      }
      const body = S.body.skimmer![b.side];
      const gun = S.gun.skimmer!.s[b.side];
      const f = headingFrame(b.a);
      const x = Math.round(b.x);
      const y = Math.round(b.y + Math.sin(this.t * 3 + b.v) * 0.7);
      g.fillStyle = '#b3cdb8';
      for (let i = 1; i < 5; i++) g.fillRect(Math.round(x - Math.cos(b.a) * (9 + i * 4)) - 1, y + ((i + Math.floor(this.t * 6)) & 1), 3, 1);
      g.drawImage(body.c, f * body.w, 0, body.w, body.h, x - body.ax, y - body.ay, body.w, body.h);
      g.drawImage(gun.c, f * gun.w, 0, gun.w, gun.h, Math.round(x - Math.cos(b.a) * 4) - gun.ax, y - 3 - gun.ay, gun.w, gun.h);
    }
    view.drawGulls(t, 0, 0, dt);
  };
}

function blur(src: Float32Array, w: number, h: number, r: number) {
  const out = new Float32Array(src.length);
  const tmp = new Float32Array(src.length);
  const n = r * 2 + 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[y * w + clamp(x + k, 0, w - 1)];
      tmp[y * w + x] = s / n;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[clamp(y + k, 0, h - 1) * w + x];
      out[y * w + x] = s / n;
    }
  return out;
}
