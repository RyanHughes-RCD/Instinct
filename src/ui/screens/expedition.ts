// Expedition tab: the live expedition when one is running, otherwise practice
// fights (pick one, run it with the current party and watch it).

import { PRACTICE_FIGHTS } from '../../data/practice';
import type { ReplaySource } from '../../game/replay';
import { toInstances } from '../../game/party';
import { runBattle, type BattleResult } from '../../sim/battle';
import { formatBattle, formatEvent } from '../../sim/logFormat';
import { BattleView } from '../battleCanvas';
import { h } from '../dom';
import type { Nav } from '../nav';
import { liveScreen } from './live';

type Outcome = { verdict: string; won: boolean; ticks: number };

const view = new BattleView();
let current: { fightId: string; result: BattleResult; src: ReplaySource } | null = null;
let shown = false; // has the current result finished playing (or been skipped)?
const history = new Map<string, Outcome[]>(); // per fight, newest last
let speed = 1;

function outcomeOf(r: BattleResult): Outcome {
  const won = r.winner === 'player';
  return { won, ticks: r.ticks, verdict: won ? `Won at tick ${r.ticks}` : r.timedOut ? 'Lost (timeout at 300)' : `Wiped at tick ${r.ticks}` };
}

/** Run the selected fight with the current party and start playback. */
export function runFight(nav: Nav): string | null {
  const st = nav.store.state;
  const fight = PRACTICE_FIGHTS.find((f) => f.id === st.fightId)!;
  if (!st.party.length) return 'Place at least one creature on the Party tab first';
  const party = toInstances(st.party, st.roster, st.unlocks);
  const result = runBattle(party, fight.enemies, fight.seed, { frames: true });
  const src: ReplaySource = { title: `Practice · ${fight.name}`, party, enemies: fight.enemies, seed: fight.seed, rules: {} };
  current = { fightId: fight.id, result, src };
  shown = false;
  const list = history.get(fight.id) ?? [];
  list.push(outcomeOf(result));
  history.set(fight.id, list.slice(-5));
  view.load(result);
  view.setSpeed(speed);
  view.play();
  return null;
}

export function expeditionScreen(nav: Nav): HTMLElement {
  if (nav.store.state.expedition) return liveScreen(nav);
  return practiceScreen(nav);
}

function practiceScreen(nav: Nav): HTMLElement {
  const st = nav.store.state;
  const fight = PRACTICE_FIGHTS.find((f) => f.id === st.fightId)!;

  const caption = h('div', { class: 'caption', 'aria-live': 'polite' }, current ? '' : 'Pick a fight and press Fight.');
  const resultBox = h('div', { class: 'result' });
  const logPre = h('pre', { class: 'log' });
  const logBox = h('details', { class: 'log-box' }, h('summary', {}, 'Full battle log'), logPre);

  const renderResult = () => {
    resultBox.replaceChildren();
    if (!current || current.fightId !== fight.id) return;
    const runs = history.get(fight.id) ?? [];
    if (!shown) {
      resultBox.append(h('span', { class: 'muted' }, 'Fighting…'));
      return;
    }
    const now = runs[runs.length - 1];
    const prev = runs[runs.length - 2];
    resultBox.append(h('strong', { class: now.won ? 'win' : 'loss' }, now.verdict));
    if (prev) resultBox.append(h('span', { class: 'muted' }, ` · previous run: ${prev.verdict}`));
    logPre.textContent = formatBattle(current.result);
  };

  view.onEvent = (_i, ev) => {
    if (!current) return;
    caption.textContent = ev ? formatEvent(ev, current.result.finalState) : 'Fight start';
  };
  view.onEnd = () => {
    shown = true;
    renderResult();
  };

  const fightBtn = h(
    'button',
    {
      class: 'primary',
      onclick: () => {
        const err = runFight(nav);
        if (err) caption.textContent = err;
        renderResult();
      },
    },
    current?.fightId === fight.id ? 'Fight again' : 'Fight',
  );

  const speedBtns = [1, 2, 4].map((n) =>
    h(
      'button',
      {
        class: 'seg',
        'aria-pressed': String(speed === n),
        onclick: () => {
          speed = n;
          view.setSpeed(n);
          speedBtns.forEach((b, i) => b.setAttribute('aria-pressed', String([1, 2, 4][i] === n)));
        },
      },
      `${n}×`,
    ),
  );

  const chips = h(
    'div',
    { class: 'chips', role: 'radiogroup', 'aria-label': 'Practice fight' },
    ...PRACTICE_FIGHTS.map((f) =>
      h('button', { class: 'chip', role: 'radio', 'aria-checked': String(f.id === fight.id), onclick: () => nav.store.setFight(f.id) }, f.name),
    ),
  );

  const wrap = h('div', { class: 'battle-wrap' }, view.canvas);
  if (current && current.fightId !== fight.id) {
    // Switching fights clears the board until the next run.
    current = null;
    view.clear();
  }
  renderResult();
  if (current && shown) logPre.textContent = formatBattle(current.result);

  return h(
    'section',
    { class: 'screen expedition' },
    h('header', { class: 'screen-head' }, h('h1', {}, 'Expedition'), h('span', { class: 'muted small' }, 'Practice fights')),
    h('div', { class: 'panel cta' }, h('span', {}, 'No expedition running.'), h('button', { class: 'primary', onclick: () => nav.go('map') }, 'Choose one on the Map')),
    h('h4', {}, 'Practice fights'),
    chips,
    h('p', { class: 'hint' }, fight.hint),
    wrap,
    caption,
    h(
      'div',
      { class: 'controls' },
      fightBtn,
      h('div', { class: 'segs', role: 'group', 'aria-label': 'Speed' }, ...speedBtns),
      h('button', { class: 'icon-btn', 'aria-label': 'Replay', title: 'Replay', onclick: () => view.hasBattle && view.restart() }, '⟲'),
      h('button', { class: 'icon-btn', 'aria-label': 'Skip to end', title: 'Skip to end', onclick: () => view.hasBattle && view.skipToEnd() }, '⏭'),
      current && current.fightId === fight.id && h('button', { onclick: () => current && nav.replay(current.src) }, 'Open replay'),
    ),
    resultBox,
    logBox,
  );
}
