// Live expedition view: progress dots, the timer to the next encounter, the
// current encounter playing on the canvas, party HP, and the wipe card.

import { EXPEDITION, difficulty, enemyType } from '../../data/expeditions';
import { blueprint } from '../../data/registry';
import {
  affixOf, battleFor, encounterClock, encounterLabel, expeditionReplay, instanceOf, isOver, maxHpOf, spOf, planEncounter, roomAt, lapRooms,
  type EncounterPlan, type ExpeditionState,
} from '../../game/expedition';
import type { BattleResult } from '../../sim/battle';
import { spellCapOf } from '../../sim/state';
import { formatEvent } from '../../sim/logFormat';
import { BattleView } from '../battleCanvas';
import { sceneUrl } from '../art';
import { h, toast } from '../dom';
import type { Nav } from '../nav';

const view = new BattleView();
/** Which battle the canvas holds: `${seed}:${index}` or `${seed}:wipe`. */
let loadedKey = '';
let loaded: BattleResult | null = null;
let speed = 1;

export function describePlan(plan: EncounterPlan): string {
  if (plan.kind === 'rest') return `Rest stop · heals ${EXPEDITION.restHealPct}% (fainted creatures get up)`;
  const counts = new Map<string, { n: number; level: number }>();
  for (const e of plan.enemies) {
    const name = blueprint(e.speciesId).name;
    const c = counts.get(name);
    counts.set(name, { n: (c?.n ?? 0) + 1, level: e.level });
  }
  const list = [...counts].map(([name, c]) => `${c.n > 1 ? `${c.n}× ` : ''}${name} (lv ${c.level})`).join(', ');
  return `${plan.kind === 'boss' ? 'Boss: ' : ''}${list}`;
}

const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function loadBattle(key: string, make: () => BattleResult): void {
  if (loadedKey === key) return;
  loadedKey = key;
  loaded = make();
  view.load(loaded);
  view.setSpeed(speed);
  view.play();
}

export function liveScreen(nav: Nav): HTMLElement {
  const e = nav.store.state.expedition as ExpeditionState;
  const inst = instanceOf(e);
  const d = difficulty(e.difficulty);
  const over = isOver(e);
  const index = over && e.wipedOn !== undefined ? e.wipedOn : e.resolved;
  const run = Math.floor(index / inst.rooms.length);
  const runStart = run * inst.rooms.length;
  const rooms = lapRooms(e, run);
  const affix = affixOf(e);

  // ---- progress dots for the current run
  const byIndex = new Map(e.results.map((r) => [r.index, r]));
  const dots = h(
    'ol',
    { class: 'dots', 'aria-label': `Run ${run + 1} progress` },
    ...rooms.map((room, slot) => {
      const i = runStart + slot;
      const r = byIndex.get(i);
      const cls = r ? (r.kind === 'rest' ? 'rest' : r.won ? 'won' : 'lost') : i === e.resolved && !over ? 'now' : '';
      const mark = room.kind === 'boss' ? 'B' : room.kind === 'rest' ? 'R' : String(slot + 1);
      return h('li', { class: `dot ${cls}`, title: encounterLabel(e, i) }, mark);
    }),
  );

  // ---- timer bar
  const barFill = h('div', { class: 'bar-fill' });
  const barText = h('span', { class: 'small' });
  const caption = h('div', { class: 'caption', 'aria-live': 'polite' });
  const updateClock = () => {
    if (over) {
      barFill.style.width = '100%';
      barText.textContent = e.completed ? 'Run complete' : `Wiped · ${encounterLabel(e, e.wipedOn!)}`;
      return;
    }
    const c = encounterClock(e, nav.now());
    barFill.style.width = `${Math.round((c.elapsed / c.total) * 100)}%`;
    barText.textContent = `${encounterLabel(e, e.resolved)} · resolves in ${fmtClock(c.total - c.elapsed)}`;
  };
  updateClock();
  const timer = setInterval(() => {
    if (!barFill.isConnected) return clearInterval(timer);
    updateClock();
  }, 500);

  // ---- canvas: play the encounter that is in progress (or the wipe)
  let planText = '';
  if (!over) {
    const plan = planEncounter(e, e.resolved);
    planText = describePlan(plan);
    if (plan.kind === 'rest') {
      loadedKey = '';
      loaded = null;
      view.clear();
      caption.textContent = `The party rests: ${roomAt(e, e.resolved).name}.`;
    } else {
      loadBattle(`${e.seed}:${e.resolved}`, () => battleFor(e, plan, true));
    }
  } else if (e.wipedOn !== undefined) {
    view.clear();
    loaded = null;
    loadedKey = '';
    caption.textContent = 'Open the replay to see what went wrong and test a fix.';
  }
  view.onEvent = (_i, ev) => {
    if (loaded) caption.textContent = ev ? formatEvent(ev, loaded.finalState) : 'Fight start';
  };
  view.onEnd = null;

  const speedBtns = [1, 2, 4].map((n) =>
    h('button', {
      class: 'seg', 'aria-pressed': String(speed === n),
      onclick: () => {
        speed = n;
        view.setSpeed(n);
        speedBtns.forEach((b, i) => b.setAttribute('aria-pressed', String([1, 2, 4][i] === n)));
      },
    }, `${n}×`),
  );

  // ---- party HP
  const party = h(
    'ul',
    { class: 'hp-list' },
    ...e.partySnapshot.map((p) => {
      const max = maxHpOf(p);
      const hp = e.hp[p.uid] ?? 0;
      const pct = Math.round((hp / max) * 100);
      const spCap = Math.max(0, spellCapOf(p));
      const spNow = spOf(e, p.uid);
      return h(
        'li',
        { class: hp > 0 ? '' : 'fainted' },
        h('span', { class: 'hp-name' }, p.name ?? blueprint(p.speciesId).name),
        h('div', { class: 'bars' },
          h('div', { class: 'hp-bar', role: 'meter', 'aria-label': 'HP', 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(hp) },
            h('div', { class: `hp-fill${pct < 35 ? ' low' : ''}`, style: `width:${pct}%` })),
          h('div', { class: 'sp-bar', role: 'meter', 'aria-label': 'Spellpower', 'aria-valuemin': '0', 'aria-valuemax': String(spCap), 'aria-valuenow': String(spNow) },
            h('div', { class: 'sp-fill', style: `width:${spCap ? Math.round((100 * spNow) / spCap) : 0}%` }))),
        h('span', { class: 'small muted' }, hp > 0 ? `${hp}/${max}` : 'Fainted', h('br', {}), `${spNow}/${spCap} SP`),
      );
    }),
  );

  // ---- actions and end cards
  const recall = () => {
    if (confirm('Recall the party? The run ends here; Seeds already earned are kept.')) {
      nav.store.recall(nav.now());
      loadedKey = '';
      view.clear();
    }
  };
  const again = () => {
    const err = nav.store.startExpedition({ type: e.type, instance: inst.id, difficulty: e.difficulty, duo: e.duo, autoRepeat: e.autoRepeat }, nav.now());
    if (err) toast(err);
  };
  let card: HTMLElement | null = null;
  if (e.wipedOn !== undefined) {
    const plan = planEncounter(e, e.wipedOn);
    card = h(
      'div',
      { class: 'panel end-card loss-card' },
      h('strong', { class: 'loss' }, `Wiped on ${encounterLabel(e, e.wipedOn)}`),
      h('p', { class: 'small' }, describePlan(plan)),
      plan.kind === 'boss' && h('p', { class: 'small muted' }, `Hint: ${enemyType(roomAt(e, e.wipedOn).type ?? inst.types[0]).bossAnswer}`),
      h(
        'div',
        { class: 'controls' },
        h('button', {
          class: 'primary',
          onclick: () => {
            const src = expeditionReplay(e, 'wipe');
            if (!src) return toast('This wipe can’t be replayed');
            nav.replay(src);
          },
        }, 'Open replay'),
        h('button', { onclick: () => nav.go('party') }, 'Edit party'),
        h('button', { onclick: again }, 'Try again'),
        h('button', { onclick: () => nav.store.recall(nav.now()) }, 'Dismiss'),
      ),
    );
  } else if (e.completed) {
    card = h(
      'div',
      { class: 'panel end-card' },
      h('strong', { class: 'win' }, `${blueprint(e.bossId).name} defeated!`),
      h('p', { class: 'small' }, `Run complete · ${e.seedsEarned} Seeds earned`),
      h('div', { class: 'controls' }, h('button', { class: 'primary', onclick: again }, 'Go again'), h('button', { onclick: () => nav.store.recall(nav.now()) }, 'Done')),
    );
  }

  const recent = e.results.slice(-6).reverse();

  return h(
    'section',
    { class: 'screen expedition live' },
    h(
      'header',
      { class: 'run-banner', style: `background-image:url(${sceneUrl(inst.scene)})` },
      h('h1', {}, inst.name),
      h('span', { class: 'muted small' }, `${inst.kind === 'raid' ? 'Raid · ' : ''}${d.name} · ${e.duo ? 'Duo · ' : ''}${e.autoRepeat ? 'Auto-repeat · ' : ''}Run ${run + 1}`),
    ),
    affix && h('p', { class: 'hint' }, `${affix.name}: ${affix.description}`),
    dots,
    h('div', { class: 'timer' }, h('div', { class: 'bar' }, barFill), barText),
    !over && h('p', { class: 'hint now-text' }, planText),
    card,
    h('div', { class: 'battle-wrap' }, view.canvas),
    caption,
    h(
      'div',
      { class: 'controls' },
      h('div', { class: 'segs', role: 'group', 'aria-label': 'Speed' }, ...speedBtns),
      h('button', { class: 'icon-btn', 'aria-label': 'Replay', title: 'Replay', onclick: () => view.hasBattle && view.restart() }, '⟲'),
      h('button', { class: 'icon-btn', 'aria-label': 'Skip to end', title: 'Skip to end', onclick: () => view.hasBattle && view.skipToEnd() }, '⏭'),
      !over && planEncounter(e, e.resolved).kind !== 'rest' &&
        h('button', { onclick: () => { const src = expeditionReplay(e, 'current'); if (src) nav.replay(src); } }, 'Debug'),
      !over && h('button', { class: 'recall', onclick: recall }, 'Recall'),
    ),
    party,
    h(
      'p',
      { class: 'small muted' },
      `Seeds earned: ${e.seedsEarned} · rooms cleared: ${e.encountersCleared} · runs completed: ${e.runsCompleted}`,
    ),
    recent.length > 0 && h('h4', {}, 'Recent'),
    recent.length > 0 && h(
      'ul',
      { class: 'recent' },
      ...recent.map((r) =>
        h('li', {},
          h('span', {}, encounterLabel(e, r.index)),
          h('span', { class: r.kind === 'rest' ? 'muted' : r.won ? 'win' : 'loss' },
            r.kind === 'rest' ? 'Rested' : r.won ? `${r.kind === 'boss' ? 'Boss down' : 'Won'} +${r.seeds}` : 'Wiped')),
      ),
    ),
  );
}
