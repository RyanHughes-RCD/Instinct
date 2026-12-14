// Simple sound effects, synthesised with Web Audio (no audio files).
// The audio context starts on the first tap, as mobile browsers require.
// The on/off and volume setting is a device preference, kept outside the save.

export type Sfx =
  | 'hit' | 'heavy' | 'heal' | 'status' | 'signal' | 'boss' | 'faint'
  | 'win' | 'lose' | 'tap' | 'hatch' | 'levelup' | 'egg';

const PREF_KEY = 'instinct-sound';
let enabled = readPref();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let lastAt = 0;

function readPref(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function soundOn(): boolean {
  return enabled;
}

export function setSound(on: boolean): void {
  enabled = on;
  try {
    localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
  } catch {
    // Storage blocked: the setting lasts for this visit.
  }
  if (on) play('tap');
}

/** Call once: unlocks audio on the first user gesture. */
export function initSound(): void {
  const unlock = () => {
    ensure();
    void ctx?.resume();
  };
  window.addEventListener('pointerdown', unlock, { once: true, capture: true });
  window.addEventListener('keydown', unlock, { once: true, capture: true });
}

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let seed = 1;
  for (let i = 0; i < d.length; i++) {
    seed = (seed * 16807) % 2147483647;
    d[i] = (seed / 2147483647) * 2 - 1;
  }
  return ctx;
}

function tone(freq: number, start: number, dur: number, opts: { type?: OscillatorType; vol?: number; to?: number } = {}): void {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'square';
  o.frequency.setValueAtTime(freq, start);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.2, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master!);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function noise(start: number, dur: number, vol: number, cutoff: number): void {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  s.connect(f).connect(g).connect(master!);
  s.start(start);
  s.stop(start + dur + 0.02);
}

const notes = (base: number, steps: number[], t: number, len: number, type: OscillatorType = 'square', vol = 0.14) =>
  steps.forEach((s, i) => tone(base * Math.pow(2, s / 12), t + i * len, len * 1.4, { type, vol }));

/** Plays a sound unless sound is off. Rapid repeats (fast-forwarded fights) are thinned out. */
export function play(sfx: Sfx): void {
  if (!enabled || !ensure() || ctx!.state !== 'running') return;
  const t = ctx!.currentTime;
  const minGap = sfx === 'tap' ? 0.02 : 0.06;
  if (t - lastAt < minGap && sfx !== 'win' && sfx !== 'lose') return;
  lastAt = t;
  switch (sfx) {
    case 'tap': tone(880, t, 0.04, { type: 'triangle', vol: 0.06 }); break;
    case 'hit': noise(t, 0.08, 0.35, 2400); tone(180, t, 0.08, { to: 90, vol: 0.12 }); break;
    case 'heavy': noise(t, 0.18, 0.5, 1200); tone(120, t, 0.2, { to: 50, vol: 0.2 }); break;
    case 'heal': notes(523, [0, 4, 7], t, 0.06, 'triangle', 0.12); break;
    case 'status': tone(330, t, 0.12, { type: 'sawtooth', to: 220, vol: 0.08 }); break;
    case 'signal': tone(988, t, 0.06, { type: 'sine', vol: 0.12 }); tone(1318, t + 0.07, 0.08, { type: 'sine', vol: 0.12 }); break;
    case 'boss': tone(70, t, 0.45, { type: 'sawtooth', to: 45, vol: 0.22 }); noise(t, 0.3, 0.2, 500); break;
    case 'faint': tone(440, t, 0.35, { type: 'square', to: 110, vol: 0.12 }); break;
    case 'win': notes(523, [0, 4, 7, 12], t, 0.09, 'square', 0.12); break;
    case 'lose': notes(392, [0, -3, -7], t, 0.16, 'triangle', 0.14); break;
    case 'egg': tone(1568, t, 0.08, { type: 'sine', vol: 0.1 }); tone(2093, t + 0.08, 0.12, { type: 'sine', vol: 0.1 }); break;
    case 'hatch': noise(t, 0.05, 0.25, 3000); notes(784, [0, 7, 12, 16], t + 0.05, 0.07, 'triangle', 0.12); break;
    case 'levelup': notes(659, [0, 5, 9, 12], t, 0.07, 'square', 0.1); break;
  }
}
