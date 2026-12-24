import { CHART, INK, RAMP, mix32, u32 } from '../game/palette';
import { sketch } from '../game/terrain';
import { clamp, fbm, hash, smooth } from '../game/util';

/** Where each mission sits on the campaign chart, as fractions. */
export const NODES: [number, number][] = [
  [0.13, 0.77],
  [0.25, 0.51],
  [0.14, 0.24],
  [0.36, 0.2],
  [0.45, 0.47],
  [0.37, 0.79],
  [0.6, 0.79],
  [0.68, 0.5],
  [0.61, 0.21],
  [0.86, 0.27],
];

const DIGIT = ['75557', '26227', '61247', '61216', '55711', '74616', '34757', '71222', '75757', '75716'];

function sounding(g: CanvasRenderingContext2D, n: number, x: number, y: number) {
  const s = String(n);
  for (let i = 0; i < s.length; i++)
    for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (+DIGIT[+s[i]][r] & (4 >> b)) g.fillRect(x + i * 4 + b, y + r, 1, 1);
}

/** Draw the sea chart: depths in white and blue, drying mud green, land buff. */
export function paintChart(c: HTMLCanvasElement, w: number, h: number, upto: number, inset = 0) {
  const nodes = NODES.map(([x, y]) => [x, inset + y * (1 - inset)]);
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const buf = new Uint32Array(img.data.buffer);
  const e = new Float32Array(w * h);
  const R = Math.min(w, h) * 0.105;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const jx = (fbm(x / 26, y / 26, 7) - 0.5) * 22;
      const jy = (fbm(x / 26, y / 26, 9) - 0.5) * 22;
      let k = fbm(x / 40, y / 40, 3) * 92 - 4;
      // Each mission gets its own island, with water between neighbours.
      let isle = 0;
      nodes.forEach(([nx, ny], i) => {
        const dx = (x + jx - nx * w) / (R * (1 + hash(i, 1, 4) * 0.55));
        const dy = (y + jy - ny * h) / (R * (0.72 + hash(i, 2, 4) * 0.3));
        isle = Math.max(isle, 150 * Math.exp(-(dx * dx + dy * dy) * 0.9));
      });
      k = Math.max(k * 0.86, isle + k * 0.35);
      // The mainland closes off the east and the far south-west.
      k += smooth(clamp((u + jx / w - 0.93) / 0.07, 0, 1)) * 150;
      k += smooth(clamp((0.06 - u + (v - 0.86) * 0.5 + jy / h) / 0.05, 0, 1)) * 130;
      e[y * w + x] = k;
    }
  const band = (k: number) => (k < 34 ? 0 : k < 60 ? 1 : k < 104 ? 2 : k < 156 ? 3 : 4);
  const cols = [CHART.deep, CHART.shoal, CHART.dry, CHART.land, CHART.high].map((s) => u32(s));
  const line = u32(CHART.line);
  const shade = u32('#c9b98a');
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const b = band(e[i]);
      const edge = band(e[y * w + Math.min(w - 1, x + 1)]) !== b || band(e[Math.min(h - 1, y + 1) * w + x]) !== b;
      let o = edge ? line : cols[b];
      if (!edge && b === 2 && (x + y * 3) % 7 === 0 && hash(x, y, 8) > 0.4) o = mix32(o, line);
      if (!edge && hash(x, y, 2) < 0.02) o = mix32(o, shade);
      buf[i] = o;
    }
  g.putImageData(img, 0, 0);

  g.fillStyle = 'rgba(70,80,86,.28)';
  for (let x = 60; x < w; x += 64) for (let y = 0; y < h; y += 3) g.fillRect(x, y, 1, 1);
  for (let y = 44; y < h; y += 64) for (let x = 0; x < w; x += 3) g.fillRect(x, y, 1, 1);

  g.fillStyle = '#5a6f78';
  for (let i = 0; i < (w * h) / 900; i++) {
    const x = Math.floor(hash(i, 5, 1) * (w - 16)) + 4;
    const y = Math.floor(hash(i, 6, 1) * (h - 14)) + 4;
    const k = e[(y + 2) * w + x + 3];
    if (k < 58) sounding(g, Math.max(1, Math.round((62 - k) / 5)), x, y);
  }

  rose(g, Math.round(w * 0.85), Math.round(h * 0.74), Math.round(Math.min(w, h) * 0.12));

  // The course so far, ruled in chart magenta. Dashes for what lies ahead.
  g.fillStyle = CHART.note;
  for (let i = 0; i < nodes.length - 1; i++) {
    const [ax, ay] = nodes[i];
    const [bx, by] = nodes[i + 1];
    const n = Math.round(Math.hypot((bx - ax) * w, (by - ay) * h));
    for (let k = 0; k < n; k++) {
      if (i >= upto && k % 6 > 2) continue;
      const x = Math.round((ax + ((bx - ax) * k) / n) * w);
      const y = Math.round((ay + ((by - ay) * k) / n) * h);
      g.fillRect(x, y, i < upto ? 2 : 1, i < upto ? 2 : 1);
    }
  }
}

function rose(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  g.fillStyle = CHART.note;
  const dot = (x: number, y: number) => g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
  for (const q of [1, 0.72]) for (let a = 0; a < 360; a += q === 1 ? 1 : 2) dot(Math.cos((a * Math.PI) / 180) * r * q, Math.sin((a * Math.PI) / 180) * r * q);
  for (let a = 0; a < 360; a += 10) for (let k = 0; k < (a % 30 ? 2 : 5); k++) dot(Math.cos((a * Math.PI) / 180) * (r - k), Math.sin((a * Math.PI) / 180) * (r - k));
  // Four-point star, one half of each arm filled.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const len = r * (i === 3 ? 1.25 : 0.68);
    for (let k = 0; k < len; k++) {
      const half = Math.max(0, (1 - k / len) * r * 0.13);
      for (let s = 0; s <= half; s++) dot(Math.cos(a) * k - Math.sin(a) * s, Math.sin(a) * k + Math.cos(a) * s);
      dot(Math.cos(a) * k + Math.sin(a) * half, Math.sin(a) * k - Math.cos(a) * half);
    }
  }
}

/** Paint a mission map with both sides marked on it. */
export function paintSketch(c: HTMLCanvasElement, rows: string[], seed: number, w: number) {
  const s = sketch(rows, seed, w);
  c.width = s.w;
  c.height = s.h;
  const g = c.getContext('2d')!;
  g.putImageData(s.img, 0, 0);
  const dot = (x: number, y: number, r: number, col: string) => {
    x = Math.round(x);
    y = Math.round(y);
    g.fillStyle = INK;
    g.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
    g.fillStyle = col;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (const m of s.marks) {
    if (m.c === 'H') dot(m.x, m.y, 4, RAMP.player[2]);
    else if (m.c === 'E' || m.c === 'X') dot(m.x, m.y, m.c === 'X' ? 5 : 4, RAMP.enemy[2]);
    else if (m.c === 'S') dot(m.x, m.y, 2, '#ffffff');
    else if (m.c === 'G') dot(m.x, m.y, 1, RAMP.enemy[2]);
    else if (m.c >= '1' && m.c <= '4') dot(Math.max(5, Math.min(s.w - 6, m.x)), Math.max(5, Math.min(s.h - 6, m.y)), 3, RAMP.enemy[2]);
  }
}
