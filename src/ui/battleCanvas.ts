// Battle view: draws both grids on a canvas and plays back a finished battle
// from its log and frames. It never runs the sim itself.

import { blueprint } from '../data/registry';
import type { BattleResult, Frame, FrameUnit, LogEvent } from '../sim/battle';
import { ELEMENT_COLORS, spriteImage } from './art';
import { play as playSfx, type Sfx } from './sound';

/** Canvas colours for the light and dark themes (the page's data-theme). */
const PALETTES = {
  light: { front: 'rgba(31,138,133,0.09)', back: 'rgba(255,255,255,0.65)', gridLine: 'rgba(23,54,64,0.10)', mid: 'rgba(23,54,64,0.18)', ink: '#173640', letter: 'rgba(23,54,64,0.85)', barBg: 'rgba(23,54,64,0.18)', strike: '23,54,64', strikeA: 0.55, halo: 'rgba(255,255,255,0.95)', heal: '#1f9a63', hurt: '#c0392b', tick: 'rgba(23,54,64,0.5)' },
  dark: { front: 'rgba(60,194,178,0.12)', back: 'rgba(255,255,255,0.05)', gridLine: 'rgba(226,244,240,0.10)', mid: 'rgba(226,244,240,0.22)', ink: '#e2f4f0', letter: 'rgba(226,244,240,0.85)', barBg: 'rgba(0,0,0,0.45)', strike: '226,244,240', strikeA: 0.6, halo: 'rgba(11,29,34,0.95)', heal: '#5fd08a', hurt: '#ff7a68', tick: 'rgba(226,244,240,0.5)' },
};
function pal(): (typeof PALETTES)['light'] {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? PALETTES.dark : PALETTES.light;
}

const TICKS_PER_SECOND = 8; // at 1×
const SAME_TICK_STAGGER = 0.35; // ticks between events that share a tick
const FLOAT_TICKS = 9;
const SIGNAL_TICKS = 7;
const STRIKE_TICKS = 2.5;

type UnitInfo = { id: string; speciesId: string; name: string; side: 'player' | 'enemy'; size: { rows: number; cols: number }; color: string; letter: string; img: HTMLImageElement };

const STATUS_TAGS: Record<string, { t: string; c: string }> = {
  guarding: { t: 'G', c: '#9ab7d6' },
  taunting: { t: 'T', c: '#e05a4f' },
  shielded: { t: 'Sh', c: '#7fc8e8' },
  burned: { t: 'Bu', c: '#e0703a' },
  poisoned: { t: 'Po', c: '#9d6fc8' },
  rooted: { t: 'Ro', c: '#7a9a3f' },
  stunned: { t: 'St', c: '#e8c950' },
  silenced: { t: 'Si', c: '#8a8fa8' },
  charging: { t: 'Ch', c: '#f0a040' },
  sunder: { t: 'Su', c: '#c84040' },
  doom: { t: 'Do', c: '#5a3a6a' },
  exposed: { t: 'Ex', c: '#f07070' },
  rallied: { t: 'Ra', c: '#e8a050' },
  thorned: { t: 'Th', c: '#6fae4f' },
};

export class BattleView {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private result: BattleResult | null = null;
  private units = new Map<string, UnitInfo>();
  private times: number[] = [];
  private clock = 0;
  private endClock = 0;
  private speed = 1;
  private playing = false;
  private last = 0;
  private raf = 0;
  private cols = 3;
  private lastIndex = -2;
  private cssW = 0;
  private cssH = 0;
  /** Unit drawn with a highlight ring (the replay's selected creature). */
  selected: string | null = null;
  /** Called when the current event changes (index into log, -1 = before the first). */
  onEvent: ((index: number, ev: LogEvent | null) => void) | null = null;
  onEnd: (() => void) | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'battle-canvas';
    this.ctx = this.canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(this.canvas);
  }

  load(result: BattleResult): void {
    if (!result.frames) throw new Error('BattleView needs a result run with { frames: true }');
    this.result = result;
    this.units.clear();
    for (const c of result.finalState.combatants) {
      const sp = blueprint(c.speciesId);
      this.units.set(c.id, {
        id: c.id, speciesId: c.speciesId, name: c.name, side: c.side, size: c.size,
        color: ELEMENT_COLORS[sp.element], letter: sp.name[0].toUpperCase(),
        img: spriteImage(c.speciesId, () => { if (!this.playing) this.draw(); }),
      });
    }
    this.cols = Math.max(result.finalState.cols.player, result.finalState.cols.enemy);
    this.times = [];
    let k = 0;
    result.log.forEach((e, i) => {
      k = i > 0 && result.log[i - 1].tick === e.tick ? k + 1 : 0;
      this.times.push(e.tick + Math.min(k * SAME_TICK_STAGGER, 0.95));
    });
    this.endClock = (this.times.at(-1) ?? 0) + 3;
    this.clock = 0;
    this.lastIndex = -2;
    this.draw();
  }

  clear(): void {
    this.pause();
    this.result = null;
    this.lastIndex = -2;
    this.draw();
  }

  get hasBattle(): boolean {
    return !!this.result;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get atEnd(): boolean {
    return this.clock >= this.endClock;
  }

  setSpeed(n: number): void {
    this.speed = n;
  }

  play(): void {
    if (!this.result || this.playing) return;
    if (this.atEnd) this.clock = 0;
    this.playing = true;
    this.last = performance.now();
    const step = (now: number) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.clock = Math.min(this.endClock, this.clock + dt * TICKS_PER_SECOND * this.speed);
      this.draw();
      if (this.atEnd) {
        this.playing = false;
        playSfx(this.result?.winner === 'player' ? 'win' : 'lose');
        this.onEnd?.();
        return;
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  pause(): void {
    this.playing = false;
    cancelAnimationFrame(this.raf);
  }

  restart(): void {
    this.pause();
    this.clock = 0;
    this.lastIndex = -2;
    this.draw();
    this.play();
  }

  /** Pause and show the board right after event `index` (-1 = the start). */
  seek(index: number): void {
    if (!this.result) return;
    this.pause();
    const i = Math.max(-1, Math.min(index, this.times.length - 1));
    // Land just after the event, past its strike/float animations' start.
    this.clock = i < 0 ? 0 : this.times[i] + 0.01;
    this.draw();
  }

  /** The event the board is showing (-1 = the start). */
  get index(): number {
    return this.result ? this.currentIndex() : -1;
  }

  /** Redraw without moving the clock (after changing `selected`). */
  redraw(): void {
    this.draw();
  }

  /** The unit drawn at a point in client (page) coordinates, if any. */
  unitAt(clientX: number, clientY: number): string | null {
    if (!this.result) return null;
    const box = this.canvas.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    const frame = this.result.frames![this.currentIndex() + 1];
    for (const u of frame.units) {
      const info = this.units.get(u.id);
      if (!info) continue;
      const r = this.rectOf(info.side, u.cell, info.size);
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return u.id;
    }
    return null;
  }

  skipToEnd(): void {
    this.pause();
    this.clock = this.endClock;
    this.draw();
    this.onEnd?.();
  }

  // ---------------------------------------------------------------- layout

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.cssW = rect.width;
    this.cssH = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  private geometry() {
    const pad = 10;
    const gap = Math.max(18, this.cssH * 0.06);
    const cs = Math.floor(Math.min((this.cssW - pad * 2) / this.cols, (this.cssH - pad * 2 - gap) / 6));
    const gridW = cs * this.cols;
    const x0 = Math.floor((this.cssW - gridW) / 2);
    const enemyTop = Math.floor((this.cssH - (cs * 6 + gap)) / 2);
    const playerTop = enemyTop + cs * 3 + gap;
    return { cs, x0, enemyTop, playerTop, gap };
  }

  /** Rect of a unit's footprint. Enemy row 0 (Front) sits nearest the middle line. */
  private rectOf(side: 'player' | 'enemy', cell: { row: number; col: number }, size: { rows: number; cols: number }) {
    const g = this.geometry();
    const x = g.x0 + cell.col * g.cs;
    const w = size.cols * g.cs;
    const hgt = size.rows * g.cs;
    const y = side === 'player' ? g.playerTop + cell.row * g.cs : g.enemyTop + (3 - cell.row - size.rows) * g.cs;
    return { x, y, w, h: hgt, cx: x + w / 2, cy: y + hgt / 2 };
  }

  // ---------------------------------------------------------------- drawing

  private currentIndex(): number {
    let lo = -1;
    for (let i = 0; i < this.times.length; i++) {
      if (this.times[i] <= this.clock) lo = i;
      else break;
    }
    return lo;
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    this.drawGrids();
    if (!this.result) return;
    const idx = this.currentIndex();
    const frame: Frame = this.result.frames![idx + 1];
    if (idx !== this.lastIndex) {
      if (this.playing && idx > this.lastIndex && idx >= 0) {
        const sfx = this.sfxFor(idx);
        if (sfx) playSfx(sfx);
      }
      this.lastIndex = idx;
      this.onEvent?.(idx, idx >= 0 ? this.result.log[idx] : null);
    }
    const byId = new Map(frame.units.map((u) => [u.id, u]));
    this.drawTethers(frame, byId);
    this.drawStrikes(idx, byId);
    for (const u of frame.units) this.drawUnit(u, idx >= 0 && this.result.log[idx].actorId === u.id && this.clock - this.times[idx] < 3);
    this.drawSignals(idx, byId);
    this.drawFloaters(idx, byId);
    this.drawTick();
  }

  /** The sound for one log event: a faint beats a boss mechanic beats damage, healing, Signals and statuses. */
  private sfxFor(idx: number): Sfx | null {
    const r = this.result!;
    const ev = r.log[idx];
    const before = new Map(r.frames![idx].units.map((u) => [u.id, u.alive]));
    if (r.frames![idx + 1].units.some((u) => !u.alive && before.get(u.id))) return 'faint';
    if (ev.bossMechanic) return 'boss';
    const dmg = ev.results.reduce((s, x) => s + Math.max(0, -x.hpDelta), 0);
    if (dmg > 0) {
      const maxHp = Math.max(...ev.results.map((x) => r.frames![idx].units.find((u) => u.id === x.targetId)?.maxHp ?? 1));
      return dmg >= maxHp * 0.25 ? 'heavy' : 'hit';
    }
    if (ev.results.some((x) => x.hpDelta > 0)) return 'heal';
    if (ev.signalsEmitted.length) return 'signal';
    if (ev.results.some((x) => x.statusesAdded.length)) return 'status';
    return null;
  }

  private drawGrids(): void {
    const ctx = this.ctx;
    const g = this.geometry();
    for (const side of ['enemy', 'player'] as const) {
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < this.cols; c++) {
          const rc = this.rectOf(side, { row: r, col: c }, { rows: 1, cols: 1 });
          ctx.fillStyle = r === 0 ? pal().front : pal().back;
          ctx.strokeStyle = pal().gridLine;
          roundRect(ctx, rc.x + 2, rc.y + 2, rc.w - 4, rc.h - 4, 8);
          ctx.fill();
          ctx.stroke();
        }
    }
    const midY = g.enemyTop + g.cs * 3 + g.gap / 2;
    ctx.strokeStyle = pal().mid;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(g.x0, midY);
    ctx.lineTo(g.x0 + g.cs * this.cols, midY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** The sprite, above the HP bar; enemies face left. The acting creature hops. */
  private drawSprite(info: UnitInfo, x: number, y: number, w: number, hgt: number, alive: boolean, active: boolean): void {
    const ctx = this.ctx;
    const area = Math.min(w, hgt * 0.86);
    const sx = x + (w - area) / 2;
    const hop = active && alive ? Math.abs(Math.sin(this.clock * 4)) * area * 0.06 : 0;
    const sy = y + hgt * 0.86 - area - hop;
    if (!info.img.complete || !info.img.naturalWidth) {
      ctx.fillStyle = pal().letter;
      ctx.font = `700 ${Math.floor(area * 0.42)}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(info.letter, x + w / 2, sy + area / 2);
      return;
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (!alive) ctx.filter = 'grayscale(1)';
    if (info.side === 'enemy') {
      ctx.translate(sx + area, sy);
      ctx.scale(-1, 1);
      ctx.drawImage(info.img, 0, 0, area, area);
    } else ctx.drawImage(info.img, sx, sy, area, area);
    ctx.restore();
  }

  private drawUnit(u: FrameUnit, active: boolean): void {
    const info = this.units.get(u.id)!;
    const ctx = this.ctx;
    const r = this.rectOf(info.side, u.cell, info.size);
    const inset = Math.max(5, r.w * 0.08);
    const x = r.x + inset;
    const y = r.y + inset;
    const w = r.w - inset * 2;
    const hgt = r.h - inset * 2;
    ctx.globalAlpha = u.alive ? 1 : 0.22;
    // Tile in the element colour
    ctx.fillStyle = info.color + '33';
    roundRect(ctx, x, y, w, hgt, 10);
    ctx.fill();
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.strokeStyle = active ? pal().ink : info.color + 'aa';
    ctx.stroke();
    ctx.lineWidth = 1;
    this.drawSprite(info, x, y, w, hgt, u.alive, active);
    if (this.selected === u.id) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#e0a800';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      roundRect(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 10);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.globalAlpha = u.alive ? 1 : 0.22;
    }
    if (!u.alive) {
      ctx.globalAlpha = 1;
      return;
    }
    // Charging ring
    if (u.charging) {
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 3);
      ctx.strokeStyle = `rgba(240,160,64,${0.5 + pulse * 0.5})`;
      ctx.lineWidth = 3;
      roundRect(ctx, x - 3, y - 3, w + 6, hgt + 6, 12);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    // HP bar
    const bh = Math.max(5, Math.floor(r.h * 0.07));
    const by = y + hgt - bh - 4;
    const bw = w - 8;
    ctx.fillStyle = pal().barBg;
    ctx.fillRect(x + 4, by, bw, bh);
    const pct = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = pct > 0.5 ? '#2fae7a' : pct > 0.25 ? '#f0b400' : '#d4513f';
    ctx.fillRect(x + 4, by, bw * pct, bh);
    // Spellpower bar (player creatures; enemies have unlimited SP)
    if (u.spMax > 0) {
      ctx.fillStyle = pal().barBg;
      ctx.fillRect(x + 4, by + bh + 1, bw, 3);
      ctx.fillStyle = '#9b8cf0';
      ctx.fillRect(x + 4, by + bh + 1, (bw * Math.max(0, u.sp)) / u.spMax, 3);
    }
    const shield = u.statuses.find((s) => s.id === 'shielded');
    if (shield && shield.value > 0) {
      ctx.fillStyle = 'rgba(127,200,232,0.9)';
      ctx.fillRect(x + 4, by - 3, Math.min(bw, (bw * shield.value) / u.maxHp), 2);
    }
    // Status tags
    ctx.font = `${Math.max(11, Math.floor(r.w * 0.14))}px 'Jersey 10', system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    let tx = x + 3;
    for (const s of u.statuses.slice(0, 5)) {
      const tag = STATUS_TAGS[s.id];
      if (!tag) continue;
      const label = s.stacks > 1 ? `${tag.t}${s.stacks}` : tag.t;
      const tw = ctx.measureText(label).width + 6;
      if (tx + tw > x + w) break;
      ctx.fillStyle = tag.c;
      roundRect(ctx, tx, y + 3, tw, 14, 4);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.fillText(label, tx + 3, y + 4);
      tx += tw + 2;
    }
    ctx.globalAlpha = 1;
  }

  private center(id: string, byId: Map<string, FrameUnit>) {
    const u = byId.get(id);
    const info = this.units.get(id);
    if (!u || !info) return null;
    return this.rectOf(info.side, u.cell, info.size);
  }

  private drawTethers(frame: Frame, byId: Map<string, FrameUnit>): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(224,90,79,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    for (const u of frame.units) {
      if (!u.alive || !u.tauntedBy) continue;
      const a = this.center(u.tauntedBy, byId);
      const b = this.center(u.id, byId);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.cx, a.cy);
      ctx.lineTo(b.cx, b.cy);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
  }

  /** A short line from attacker to each damaged target right after an action. */
  private drawStrikes(idx: number, byId: Map<string, FrameUnit>): void {
    const ctx = this.ctx;
    for (let i = idx; i >= 0 && this.clock - this.times[i] < STRIKE_TICKS; i--) {
      const ev = this.result!.log[i];
      const a = this.center(ev.actorId, byId);
      if (!a) continue;
      const alpha = 1 - (this.clock - this.times[i]) / STRIKE_TICKS;
      for (const r of ev.results) {
        if (r.targetId === ev.actorId) continue;
        const b = this.center(r.targetId, byId);
        if (!b) continue;
        ctx.strokeStyle = r.hpDelta > 0 ? `rgba(47,174,122,${alpha})` : `rgba(${pal().strike},${alpha * pal().strikeA})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a.cx, a.cy);
        ctx.lineTo(b.cx, b.cy);
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }

  private drawSignals(idx: number, byId: Map<string, FrameUnit>): void {
    const ctx = this.ctx;
    for (let i = idx; i >= 0 && this.clock - this.times[i] < SIGNAL_TICKS; i--) {
      const ev = this.result!.log[i];
      if (!ev.signalsEmitted.length) continue;
      const a = this.center(ev.actorId, byId);
      if (!a) continue;
      const alpha = 1 - (this.clock - this.times[i]) / SIGNAL_TICKS;
      const side = this.units.get(ev.actorId)!.side;
      // Lines to allies who heard it
      ctx.strokeStyle = `rgba(90,160,240,${alpha * 0.8})`;
      ctx.lineWidth = 1.5;
      for (const [id, info] of this.units) {
        if (info.side !== side || id === ev.actorId || !byId.get(id)?.alive) continue;
        const b = this.center(id, byId)!;
        ctx.beginPath();
        ctx.moveTo(a.cx, a.y);
        ctx.lineTo(b.cx, b.cy);
        ctx.stroke();
      }
      // Bubble
      const text = ev.signalsEmitted.map((s) => s[0].toUpperCase() + s.slice(1)).join(' ');
      ctx.font = "15px 'Jersey 10', system-ui, sans-serif";
      const tw = ctx.measureText(text).width + 14;
      const bx = a.cx - tw / 2;
      const by = a.y - 6 - 20;
      ctx.globalAlpha = Math.max(0.2, alpha);
      ctx.fillStyle = '#2f74c9';
      roundRect(ctx, bx, by, tw, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, a.cx, by + 10);
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = 1;
  }

  private drawFloaters(idx: number, byId: Map<string, FrameUnit>): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = idx; i >= 0 && this.clock - this.times[i] < FLOAT_TICKS; i--) {
      const ev = this.result!.log[i];
      const age = (this.clock - this.times[i]) / FLOAT_TICKS;
      for (const r of ev.results) {
        if (!r.hpDelta) continue;
        const b = this.center(r.targetId, byId);
        if (!b) continue;
        const text = r.hpDelta > 0 ? `+${r.hpDelta}` : `${r.hpDelta}`;
        ctx.globalAlpha = 1 - age;
        ctx.font = `${Math.floor(20 + 5 * (1 - age))}px 'Jersey 10', system-ui, sans-serif`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = pal().halo;
        const y = b.cy - b.h * 0.15 - age * b.h * 0.45;
        ctx.strokeText(text, b.cx, y);
        ctx.fillStyle = r.hpDelta > 0 ? pal().heal : pal().hurt;
        ctx.fillText(text, b.cx, y);
      }
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
  }

  private drawTick(): void {
    const ctx = this.ctx;
    ctx.font = "14px 'Jersey 10', ui-monospace, monospace";
    ctx.fillStyle = pal().tick;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(`tick ${Math.min(Math.floor(this.clock), this.result!.ticks)}`, this.cssW - 6, 4);
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
