// Map tab: choose an enemy type and difficulty, read the boss card, start a run.

import { DIFFICULTIES, DUO, ENEMY_TYPES, enemyType, difficulty, type DifficultyId, type EnemyTypeId } from '../../data/expeditions';
import { blueprint } from '../../data/registry';
import { partyCap, weeklyAffix } from '../../game/expedition';
import { difficultyLock } from '../../game/progression';
import { h, toast } from '../dom';
import type { Nav } from '../nav';
import { MOONSTONES } from '../../data/banners';
import { legendaryDef } from '../../data/gear';
import { featured } from '../../game/banners';
import { denView } from './loot';

// Picker state survives re-renders but isn't saved.
const pick: { type: EnemyTypeId; difficulty: DifficultyId; duo: boolean; autoRepeat: boolean } = {
  type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: true,
};

export function mapScreen(nav: Nav): HTMLElement {
  const st = nav.store.state;
  const t = enemyType(pick.type);
  const d = difficulty(pick.difficulty);
  const boss = blueprint(t.bossId);
  const cap = Math.min(partyCap(pick), st.unlocks.partySize);
  const lock = difficultyLock(st.tamer.rank, pick.difficulty);
  const count = st.party.length;
  const wideCells = st.party.filter((p) => p.cell.col >= d.gridCols).length;
  const clears = st.bossClears[t.bossId] ?? [];
  const affix = weeklyAffix(pick.difficulty, nav.now());

  let problem: string | null = null;
  if (!t.mvp) problem = `${t.name} expeditions arrive after the MVP`;
  else if (lock) problem = `${d.name}: ${lock}`;
  else if (!count) problem = 'Place at least one creature on the Party tab';
  else if (count > cap) problem = `Party is ${count}/${cap}: bench ${count - cap} on the Party tab`;
  else if (wideCells) problem = `${d.name} uses a 3-column grid: move creatures out of the Flank column`;

  const chip = (label: string, checked: boolean, onclick: () => void, locked = false) =>
    h('button', { class: `chip${locked ? ' locked' : ''}`, role: 'radio', 'aria-checked': String(checked), onclick }, label);
  const rerender = () => nav.go('map');

  const toggle = (label: string, note: string, on: boolean, set: (v: boolean) => void) =>
    h(
      'label',
      { class: 'toggle' },
      h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }),
      h('span', {}, h('strong', {}, label), h('span', { class: 'muted small' }, ` · ${note}`)),
    );

  const running = st.expedition;
  const start = () => {
    if (problem) return toast(problem);
    if (running && !confirm('Replace the expedition that is running? Seeds already earned are kept.')) return;
    const err = nav.store.startExpedition({ ...pick }, nav.now());
    if (err) return toast(err);
    nav.go('expedition');
  };

  return h(
    'section',
    { class: 'screen map' },
    h('header', { class: 'screen-head' }, h('h1', {}, 'Map'), h('span', { class: 'muted small' }, `${st.tamer.seeds} Seeds`)),
    h('h4', {}, 'Enemy type'),
    h(
      'div',
      { class: 'chips wrap', role: 'radiogroup', 'aria-label': 'Enemy type' },
      ...ENEMY_TYPES.map((x) => chip(x.name, x.id === pick.type, () => { pick.type = x.id; rerender(); }, !x.mvp)),
    ),
    h('p', { class: 'hint' }, `${t.biome} · ${t.does}`),
    h('h4', {}, 'Difficulty'),
    h(
      'div',
      { class: 'chips', role: 'radiogroup', 'aria-label': 'Difficulty' },
      ...DIFFICULTIES.map((x) =>
        chip(`${(st.bossClears[t.bossId] ?? []).includes(x.id) ? '✓ ' : difficultyLock(st.tamer.rank, x.id) ? '🔒 ' : ''}${x.name}`, x.id === pick.difficulty, () => { pick.difficulty = x.id; rerender(); }, !!difficultyLock(st.tamer.rank, x.id)),
      ),
    ),
    h(
      'p',
      { class: 'hint' },
      `Levels ${d.levels[0]}–${d.levels[1]} · ${d.enemies[0]}–${d.enemies[1]} enemies · party up to ${d.partyCap}${st.unlocks.partySize < d.partyCap ? ` (you can field ${st.unlocks.partySize})` : ''} · ${d.gridCols}-column grid${d.rules?.doomDamagePct ? ` · Doom deals ${d.rules.doomDamagePct}% HP instead of fainting` : ''}`,
    ),
    h(
      'div',
      { class: 'panel boss-card' },
      h('div', { class: 'boss-head' }, h('strong', {}, boss.name), h('span', { class: 'muted small' }, `Boss · level ${d.bossLevel}`)),
      h('p', {}, h('span', { class: 'muted' }, 'Mechanic: '), t.bossMechanic),
      h('p', {}, h('span', { class: 'muted' }, 'Answer: '), t.bossAnswer),
      d.heroicMechanics && h('p', {}, h('span', { class: 'muted' }, 'Heroic: '), t.heroicMechanic),
      affix && h('p', {}, h('span', { class: 'muted' }, 'This week: '), h('strong', {}, affix.name), ` · ${affix.description}`),
      h('p', { class: 'muted small' }, `Rewards: ${t.rewards} · first clear: ${d.firstClear}${clears.includes(pick.difficulty) ? ' (cleared)' : ''}` +
        ` · Moonstones: ${clears.includes(pick.difficulty) ? '' : `${MOONSTONES.firstClear[pick.difficulty]} first clear, `}${MOONSTONES.dailyBoss[pick.difficulty]} per boss kill (${MOONSTONES.dailyBossKills} a day)`),
      (() => {
        const f = featured(nav.now());
        return h('p', { class: 'small' }, h('span', { class: 'muted' }, 'Banners this week: '),
          h('strong', {}, `★ ${blueprint(f.epic).name}`), ' · ', h('strong', {}, `★ ${legendaryDef(f.legendary).name}`), ' ',
          h('button', { class: 'small-btn', onclick: () => { denView.tab = 'banners'; nav.go('den'); } }, `☾ ${st.banners.moonstones}`));
      })(),
    ),
    h(
      'div',
      { class: 'panel toggles' },
      toggle('Duo', `2 creatures, ${-DUO.enemyDelta} fewer enemy per fight, lower levels, a weaker boss. Clears count`, pick.duo, (v) => { pick.duo = v; rerender(); }),
      toggle('Auto-repeat', 'start again after the boss until a wipe', pick.autoRepeat, (v) => { pick.autoRepeat = v; }),
    ),
    h(
      'div',
      { class: 'start-row' },
      h('span', { class: count > cap ? 'loss' : 'muted' }, `Party ${count}/${cap}`),
      h('button', { class: 'primary', onclick: start, 'aria-disabled': problem ? 'true' : undefined }, running ? 'Start (replaces run)' : 'Start expedition'),
    ),
    problem && h('p', { class: 'hint warn-text' }, problem),
    h('p', { class: 'hint' }, '9 encounters, one every 90 seconds, even with the tab closed (up to 8 hours). Encounter 4 is a Rest stop that heals 50%; encounter 9 is the boss.'),
  );
}
