// M1 debug page: runs the Ironhide Behemoth fight with and without the
// tank-swap habit and prints the plain-language log.

import { BEHEMOTH_SEED, behemothScenario } from '../data/scenarios';
import { moveDef } from '../data/moves';
import type { CreatureInstance, Habit } from '../data/types';
import { runBattle, type BattleResult } from '../sim/battle';
import { formatBattle } from '../sim/logFormat';
import { buildHabits } from '../sim/state';
import { blueprint } from '../data/registry';

function habitText(h: Habit): string {
  const action = moveDef(h.action)?.name ?? h.action;
  return `${h.condition}${h.param !== undefined ? ' ' + h.param : ''} → ${h.target} → ${action}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function partyList(player: CreatureInstance[]): HTMLElement {
  const ol = el('ol');
  for (const p of player) {
    const sp = blueprint(p.speciesId);
    const { habits, instinctCount } = buildHabits(p);
    const li = el('li', {}, `${sp.name} (${sp.subRole}, row ${p.cell.row} col ${p.cell.col}): `);
    li.append(habits.length ? habits.map((h, i) => (i < instinctCount ? `[Instinct] ` : '') + habitText(h)).join(' ; ') : 'no habits (default attack)');
    ol.append(li);
  }
  return ol;
}

function summary(title: string, r: BattleResult, player: CreatureInstance[]): HTMLElement {
  const won = r.winner === 'player';
  const verdict = won ? `Won at tick ${r.ticks}` : r.timedOut ? 'Lost (timeout at 300)' : `Wiped at tick ${r.ticks}`;
  const taunts = r.log.filter((e) => e.action === 'taunt').length;
  return el(
    'div',
    { className: 'card' },
    el('h2', {}, title),
    el('div', { className: won ? 'win' : 'loss' }, verdict),
    el('div', { className: 'meta' }, `${r.log.length} actions · ${taunts} taunts · final hash ${r.log.at(-1)?.stateHash}`),
    partyList(player),
  );
}

export function mountBehemothDebug(root: HTMLElement): void {
  const seedInput = el('input', { type: 'number', value: String(BEHEMOTH_SEED), inputMode: 'numeric' });
  const runBtn = el('button', { className: 'primary', textContent: 'Run both' });
  const randBtn = el('button', { textContent: 'New seed' });
  const cards = el('div', { className: 'cards' });
  const tabWith = el('button', { textContent: 'Log: with swap' });
  const tabWithout = el('button', { textContent: 'Log: without swap' });
  const pre = el('pre', { className: 'log' });
  let logs: [string, string] = ['', ''];

  const show = (i: 0 | 1) => {
    pre.textContent = logs[i];
    tabWith.setAttribute('aria-pressed', String(i === 0));
    tabWithout.setAttribute('aria-pressed', String(i === 1));
  };

  const run = () => {
    const seed = Number(seedInput.value) | 0;
    const a = behemothScenario(true);
    const b = behemothScenario(false);
    const ra = runBattle(a.player, a.enemy, seed);
    const rb = runBattle(b.player, b.enemy, seed);
    cards.replaceChildren(summary('With tank swap', ra, a.player), summary('Without tank swap', rb, b.player));
    logs = [formatBattle(ra), formatBattle(rb)];
    show(0);
  };

  runBtn.onclick = run;
  // UI-side seed picking is fine: the sim itself only ever receives the number.
  randBtn.onclick = () => {
    seedInput.value = String(Math.floor(Math.random() * 1e9));
    run();
  };
  tabWith.onclick = () => show(0);
  tabWithout.onclick = () => show(1);

  root.replaceChildren(
    el('h1', {}, 'Instinct · sim debug (M1)'),
    el('p', { className: 'sub' }, 'Ironhide Behemoth (2×2, Sunder on hit) vs Cragling + Bramblehorn + Sporeling, level 12.'),
    el('div', { className: 'controls' }, el('label', {}, 'Seed', seedInput), runBtn, randBtn),
    cards,
    el('div', { className: 'tabs' }, tabWith, tabWithout),
    pre,
  );
  run();
}
