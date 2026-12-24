/**
 * All sound is synthesised: noise bursts for guns, filtered saws for the
 * foghorn, and a small step sequencer for the shanty.
 */

type Wave = OscillatorType;

export type Sfx =
  | 'rifle'
  | 'mg'
  | 'cannon'
  | 'harpoon'
  | 'mortar'
  | 'boom'
  | 'bigboom'
  | 'splash'
  | 'pick'
  | 'move'
  | 'attack'
  | 'click'
  | 'deny'
  | 'ready'
  | 'taken'
  | 'lostworks'
  | 'alarm'
  | 'horn'
  | 'tick'
  | 'win'
  | 'lose'
  | 'flare'
  | 'wrench'
  | 'ship'
  | 'warn'
  | 'gravel'
  | 'arm';

const GAP: Partial<Record<Sfx, number>> = { rifle: 0.06, mg: 0.05, cannon: 0.06, harpoon: 0.08, boom: 0.06, splash: 0.08, mortar: 0.1, move: 0.05, pick: 0.04 };

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// D dorian, eighth notes, eight bars. 0 is a rest, -1 holds the last note.
const LEAD = [
  74, 0, 77, 76, 74, 0, 69, 0, 72, 0, 76, 74, 72, 0, 67, 0, 74, 0, 77, 79, 81, 0, 77, 0, 76, -1, -1, 0, 69, 0, 71, 72,
  77, 0, 81, 79, 77, 0, 72, 0, 76, 0, 79, 77, 76, 0, 72, 0, 74, 76, 77, 74, 69, 0, 72, 0, 74, -1, -1, -1, 0, 0, 0, 0,
];
const BASS = [38, 36, 38, 33, 41, 36, 38, 38];
const CHORD = [
  [62, 65, 69],
  [60, 64, 67],
  [62, 65, 69],
  [57, 60, 64],
  [65, 69, 72],
  [60, 64, 67],
  [62, 65, 69],
  [62, 65, 69],
];

export class Audio {
  sound = true;
  music = true;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private tune!: GainNode;
  private noise!: AudioBuffer;
  private last = new Map<Sfx, number>();
  private timer = 0;
  private step = 0;
  private nextAt = 0;
  private mood: 'off' | 'calm' | 'battle' = 'off';

  /** Browsers only allow sound after a key press or tap. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const c = new AC();
    this.ctx = c;
    this.master = c.createGain();
    const squash = c.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    this.master.connect(squash).connect(c.destination);
    this.sfx = c.createGain();
    this.tune = c.createGain();
    this.sfx.connect(this.master);
    this.tune.connect(this.master);
    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = buf.getChannelData(0);
    // Hold each sample for a few frames: crunchy, like an old sound card.
    let v = 0;
    for (let i = 0; i < d.length; i++) {
      if (i % 3 === 0) v = Math.random() * 2 - 1;
      d[i] = v;
    }
    this.noise = buf;
    this.apply();
    this.setMood(this.mood);
  }

  apply() {
    if (!this.ctx) return;
    this.master.gain.value = this.sound ? 0.8 : 0;
    this.tune.gain.setTargetAtTime(this.music ? 0.32 : 0, this.ctx.currentTime, 0.1);
    this.sfx.gain.value = 0.75;
  }

  setMood(m: 'off' | 'calm' | 'battle') {
    this.mood = m;
    if (!this.ctx) return;
    if (m === 'off') {
      clearInterval(this.timer);
      this.timer = 0;
    } else if (!this.timer) {
      this.step = 0;
      this.nextAt = this.ctx.currentTime + 0.15;
      this.timer = window.setInterval(() => this.schedule(), 60);
    }
  }

  /** Stop everything while the tab is hidden. */
  hush(quiet: boolean) {
    if (!this.ctx) return;
    if (quiet) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  private schedule() {
    const c = this.ctx!;
    if (c.state !== 'running') return;
    if (this.nextAt < c.currentTime - 0.3) this.nextAt = c.currentTime + 0.05;
    const battle = this.mood === 'battle';
    const beat = battle ? 0.235 : 0.285;
    while (this.nextAt < c.currentTime + 0.18) {
      const i = this.step % 64;
      const bar = i >> 3;
      const e = i & 7;
      const verse = Math.floor(this.step / 64) % 4;
      const at = this.nextAt;
      // The tune rests every other time round so it never wears out.
      if (verse === 1 || verse === 2) {
        const n = LEAD[i];
        if (n > 0) {
          let len = 1;
          while (LEAD[i + len] === -1) len++;
          this.tone(this.tune, 'square', NOTE(n), at, beat * (len + 0.7), 0.075, 1400, 5);
        }
      }
      const b = BASS[bar];
      if (e === 0 || e === 4 || (battle && (e === 3 || e === 6))) this.tone(this.tune, 'triangle', NOTE(e === 4 ? b + 7 : b), at, beat * 1.5, 0.34, 900);
      if (e % 2 === 1 || verse === 0 || verse === 3) this.tone(this.tune, 'square', NOTE(CHORD[bar][(e + (verse > 1 ? 1 : 0)) % 3] + (e > 4 ? 12 : 0)), at, beat * 0.55, 0.026, 2200);
      if (battle) {
        if (e === 0 || e === 4) this.thud(this.tune, at, 0.22);
        if (e === 2 || e === 6) this.hiss(this.tune, at, 0.07, 0.11, 2400, 1200);
        if (e % 2 === 1) this.hiss(this.tune, at, 0.025, 0.05, 7000, 6000);
      }
      this.nextAt += beat;
      this.step++;
    }
  }

  // --------------------------------------------------------------- voices

  private tone(out: AudioNode, type: Wave, f: number, at: number, len: number, vol: number, cut = 4000, vib = 0, to = f) {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cut;
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
    if (vib) {
      const l = c.createOscillator();
      const lg = c.createGain();
      l.frequency.value = 5.5;
      lg.gain.value = vib;
      l.connect(lg).connect(o.detune);
      l.start(at);
      l.stop(at + len + 0.05);
    }
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(lp).connect(g).connect(out);
    o.start(at);
    o.stop(at + len + 0.03);
  }

  private hiss(out: AudioNode, at: number, vol: number, len: number, f0: number, f1: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = type;
    bp.frequency.setValueAtTime(f0, at);
    bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(bp).connect(g).connect(out);
    s.start(at, Math.random() * 0.7);
    s.stop(at + len + 0.02);
  }

  private thud(out: AudioNode, at: number, vol: number) {
    this.tone(out, 'sine', 120, at, 0.14, vol, 2000, 0, 45);
  }

  /** Volume 0..1 falls off with distance from the middle of the screen. */
  play(s: Sfx, vol = 1) {
    const c = this.ctx;
    if (!c || !this.sound || vol < 0.03 || c.state !== 'running') return;
    const t = c.currentTime;
    if (t - (this.last.get(s) ?? -9) < (GAP[s] ?? 0)) return;
    this.last.set(s, t);
    const o = this.sfx;
    const v = vol;
    const r = 0.92 + Math.random() * 0.16;
    switch (s) {
      case 'rifle':
        for (let i = 0; i < 2; i++) this.hiss(o, t + i * 0.055, 0.2 * v, 0.07, 3800 * r, 700);
        break;
      case 'mg':
        this.hiss(o, t, 0.15 * v, 0.05, 2800 * r, 900);
        break;
      case 'cannon':
        this.hiss(o, t, 0.4 * v, 0.2, 1700 * r, 120);
        this.tone(o, 'sine', 150 * r, t, 0.17, 0.42 * v, 2000, 0, 42);
        break;
      case 'harpoon':
        this.tone(o, 'sawtooth', 720 * r, t, 0.13, 0.13 * v, 2600, 0, 170);
        this.hiss(o, t, 0.13 * v, 0.16, 5200, 1600, 'bandpass');
        break;
      case 'mortar':
        this.tone(o, 'sine', 210 * r, t, 0.13, 0.42 * v, 900, 0, 70);
        this.hiss(o, t, 0.13 * v, 0.1, 900, 200);
        break;
      case 'boom':
        this.hiss(o, t, 0.42 * v, 0.42, 1300 * r, 70);
        this.tone(o, 'triangle', 95 * r, t, 0.3, 0.36 * v, 700, 0, 32);
        break;
      case 'bigboom':
        this.hiss(o, t, 0.65 * v, 1.5, 1500, 45);
        this.hiss(o, t + 0.16, 0.45 * v, 1.1, 800, 45);
        this.tone(o, 'triangle', 80, t, 1, 0.55 * v, 500, 0, 24);
        break;
      case 'splash':
        this.hiss(o, t, 0.24 * v, 0.34, 2600 * r, 420, 'bandpass');
        break;
      case 'pick':
        this.tone(o, 'square', 520, t, 0.05, 0.11 * v, 3000);
        this.tone(o, 'square', 700, t + 0.045, 0.06, 0.11 * v, 3000);
        break;
      case 'move':
        this.tone(o, 'square', 392 * r, t, 0.05, 0.11 * v, 2400);
        this.tone(o, 'square', 330 * r, t + 0.055, 0.08, 0.11 * v, 2400);
        break;
      case 'attack':
        this.tone(o, 'square', 330 * r, t, 0.05, 0.12 * v, 2400);
        this.tone(o, 'square', 494 * r, t + 0.055, 0.1, 0.12 * v, 2400);
        break;
      case 'click':
        this.tone(o, 'square', 880, t, 0.03, 0.09 * v, 3600);
        break;
      case 'deny':
        this.tone(o, 'square', 150, t, 0.09, 0.1 * v, 900);
        this.tone(o, 'square', 120, t + 0.1, 0.12, 0.1 * v, 900);
        break;
      case 'ready':
        [523, 659, 784].forEach((f, i) => this.tone(o, 'square', f, t + i * 0.07, 0.1, 0.1 * v, 3000));
        break;
      case 'taken':
        [440, 587, 740, 880].forEach((f, i) => this.tone(o, 'triangle', f, t + i * 0.09, 0.2, 0.16 * v, 3600));
        break;
      case 'lostworks':
        [440, 370, 294].forEach((f, i) => this.tone(o, 'triangle', f, t + i * 0.12, 0.22, 0.16 * v, 2400));
        break;
      case 'alarm':
        [622, 466, 622, 466].forEach((f, i) => this.tone(o, 'square', f, t + i * 0.13, 0.12, 0.17 * v, 2200));
        break;
      case 'horn':
        for (const f of [87, 87.8, 130.6]) this.tone(o, 'sawtooth', f, t, 2.1, 0.13 * v, 420, 0, f * 0.985);
        break;
      case 'tick':
        this.tone(o, 'square', 1100, t, 0.025, 0.09 * v, 5000);
        break;
      case 'flare':
        this.tone(o, 'triangle', 420, t, 0.5, 0.16 * v, 3000, 0, 1500);
        this.hiss(o, t + 0.5, 0.2 * v, 0.7, 6000, 2400, 'bandpass');
        break;
      case 'wrench':
        [0, 0.13, 0.26].forEach((d, i) => {
          this.tone(o, 'square', 1900 - i * 260, t + d, 0.05, 0.08 * v, 5200);
          this.hiss(o, t + d, 0.12 * v, 0.04, 5200, 3000, 'bandpass');
        });
        break;
      case 'ship':
        for (let i = 0; i < 4; i++) {
          this.hiss(o, t + i * 0.24, 0.3 * v, 0.5, 520, 60);
          this.tone(o, 'sine', 70, t + i * 0.24, 0.35, 0.3 * v, 300, 0, 34);
        }
        break;
      case 'warn':
        [880, 660, 880, 660, 880].forEach((f, i) => this.tone(o, 'square', f, t + i * 0.16, 0.13, 0.13 * v, 2600));
        this.tone(o, 'triangle', 1500, t + 0.9, 1.6, 0.12 * v, 2600, 0, 380);
        break;
      case 'gravel':
        for (let i = 0; i < 3; i++) this.hiss(o, t + i * 0.09, 0.22 * v, 0.12, 1500, 300);
        this.thud(o, t + 0.1, 0.25 * v);
        break;
      case 'arm':
        this.tone(o, 'square', 1300, t, 0.03, 0.07 * v, 4200);
        this.tone(o, 'square', 900, t + 0.07, 0.04, 0.08 * v, 4200);
        break;
      case 'win':
        [294, 370, 440, 587, 440, 587, 740].forEach((f, i) => this.tone(o, 'square', f, t + i * 0.13, i === 6 ? 0.7 : 0.16, 0.08 * v, 2800, i === 6 ? 12 : 0));
        [147, 147, 220, 294].forEach((f, i) => this.tone(o, 'triangle', f, t + i * 0.26, 0.3, 0.22 * v, 1200));
        break;
      case 'lose':
        [294, 277, 262, 220].forEach((f, i) => this.tone(o, 'square', f, t + i * 0.26, i === 3 ? 0.9 : 0.28, 0.14 * v, 1400, i === 3 ? 14 : 0));
        break;
    }
  }
}

/** One shared instance: browsers cap the number of audio contexts. */
export const audio = new Audio();
