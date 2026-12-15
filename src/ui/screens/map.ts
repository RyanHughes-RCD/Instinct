// Map tab: choose a dungeon or raid and a difficulty, read the boss cards, start a run.

import { DIFFICULTIES, DUO, EXPEDITION, enemyType, difficulty, type DifficultyId } from '../../data/expeditions';
import { DUNGEONS, RAIDS, instanceDef, type InstanceDef } from '../../data/dungeons';
import { blueprint } from '../../data/registry';
import { bossesOf, partyCap, raidLock, weeklyAffix } from '../../game/expedition';
import { difficultyLock } from '../../game/progression';
import { h, toast } from '../dom';
import type { Nav } from '../nav';
import { MOONSTONES } from '../../data/banners';
import { legendaryDef } from '../../data/gear';
import { featured } from '../../game/banners';
import { sceneUrl } from '../art';
import { denView } from './loot';

// Picker state survives re-renders but isn't saved.
const pick: { tab: 'dungeon' | 'raid'; dungeon: string; raid: string; difficulty: DifficultyId; duo: boolean; autoRepeat: boolean } = {
  tab: 'dungeon', dungeon: DUNGEONS[0].id, raid: RAIDS[0].id, difficulty: 'novice', duo: false, autoRepeat: true,
};

export function mapScreen(nav: Nav): HTMLElement {
  const st = nav.store.state;
  const inst = instanceDef(pick.tab === 'raid' ? pick.raid : pick.dungeon);
  // A raid can't be run below its lowest difficulty: snap to it.
  if (inst.difficulties && !inst.difficulties.includes(pick.difficulty)) pick.difficulty = inst.difficulties[0];
  const params = { type: inst.types[0], instance: inst.id, difficulty: pick.difficulty, duo: pick.duo, autoRepeat: pick.autoRepeat };
  const d = difficulty(pick.difficulty);
  const cap = Math.min(partyCap(params), st.unlocks.partySize);
  const lock = difficultyLock(st.tamer.rank, pick.difficulty) ?? raidLock(inst, pick.difficulty, st.bossClears);
  const count = st.party.length;
  const wideCells = st.party.filter((p) => p.cell.col >= d.gridCols).length;
  const affix = weeklyAffix(pick.difficulty, nav.now());
  const bosses = bossesOf(inst);
  const cleared = (diff: DifficultyId) => bosses.every((b) => (st.bossClears[b] ?? []).includes(diff));

  let problem: string | null = null;
  if (lock) problem = `${d.name}: ${lock}`;
  else if (!count) problem = 'Place at least one creature on the Party tab';
  else if (count > cap) problem = `Party is ${count}/${cap}: bench ${count - cap} on the Party tab`;
  else if (wideCells) problem = `${d.name} uses a 3-column grid: move creatures out of the Flank column`;

  const rerender = () => nav.go('map');
  const chip = (label: string, checked: boolean, onclick: () => void, locked = false) =>
    h('button', { class: `chip${locked ? ' locked' : ''}`, role: 'radio', 'aria-checked': String(checked), onclick }, label);
  const toggle = (label: string, note: string, on: boolean, set: (v: boolean) => void) =>
    h('label', { class: 'toggle' },
      h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }),
      h('span', {}, h('strong', {}, label), h('span', { class: 'muted small' }, ` · ${note}`)));

  const running = st.expedition;
  const start = () => {
    if (problem) return toast(problem);
    if (running && !confirm('Replace the run in progress? Seeds already earned are kept.')) return;
    const err = nav.store.startExpedition(params, nav.now());
    if (err) return toast(err);
    nav.go('expedition');
  };

  // ---- the dungeon / raid list
  const card = (x: InstanceDef) => {
    const selected = x.id === inst.id;
    const xBosses = bossesOf(x);
    const marks = DIFFICULTIES.filter((dd) => !x.difficulties || x.difficulties.includes(dd.id))
      .map((dd) => (xBosses.every((b) => (st.bossClears[b] ?? []).includes(dd.id)) ? '✓' : '·') + dd.name[0]).join(' ');
    return h('button', {
      class: `place-card${selected ? ' selected' : ''}`, role: 'radio', 'aria-checked': String(selected),
      onclick: () => { if (x.kind === 'raid') pick.raid = x.id; else pick.dungeon = x.id; rerender(); },
    },
    h('span', { class: 'place-art', style: `background-image:url(${sceneUrl(x.scene)})` }),
    h('span', { class: 'place-text' },
      h('strong', {}, x.name),
      h('span', { class: 'small muted' }, x.kind === 'raid'
        ? `${xBosses.map((b) => blueprint(b).name).join(' → ')}`
        : `${enemyType(x.types[0]).biome} · ${enemyType(x.types[0]).name}`),
      h('span', { class: 'small place-marks', 'aria-label': 'Boss clears by difficulty' }, marks)));
  };

  const bossCard = (typeId: InstanceDef['types'][number], i: number) => {
    const t = enemyType(typeId);
    const boss = blueprint(t.bossId);
    return h('div', { class: 'panel boss-card' },
      h('div', { class: 'boss-head' }, h('strong', {}, boss.name),
        h('span', { class: 'muted small' }, `${inst.kind === 'raid' ? `Wing ${i + 1} boss` : 'Boss'} · level ${d.bossLevel}`)),
      h('p', {}, h('span', { class: 'muted' }, 'Mechanic: '), t.bossMechanic),
      h('p', {}, h('span', { class: 'muted' }, 'Answer: '), t.bossAnswer),
      d.heroicMechanics && h('p', {}, h('span', { class: 'muted' }, 'Heroic: '), t.heroicMechanic),
      h('p', { class: 'muted small' }, `What helps: ${t.rewards}`));
  };

  const rooms = inst.rooms;
  const restNames = rooms.filter((r) => r.kind === 'rest').map((r) => r.name);
  const clearsHere = cleared(pick.difficulty);
  const f = featured(nav.now());

  return h(
    'section',
    { class: 'screen map' },
    h('header', { class: 'screen-head' }, h('h1', {}, 'Map'), h('span', { class: 'muted small' }, `${st.tamer.seeds} Seeds`)),
    h('div', { class: 'segs', role: 'tablist', 'aria-label': 'Dungeons or raids' },
      h('button', { class: 'seg', role: 'tab', 'aria-pressed': String(pick.tab === 'dungeon'), onclick: () => { pick.tab = 'dungeon'; rerender(); } }, 'Dungeons'),
      h('button', { class: 'seg', role: 'tab', 'aria-pressed': String(pick.tab === 'raid'), onclick: () => { pick.tab = 'raid'; rerender(); } }, 'Raids')),
    h('p', { class: 'hint' }, pick.tab === 'raid'
      ? 'Raids chain two dungeons’ wings and both their bosses into one run. Clear both dungeons on a difficulty to open its raid. Raid bosses roll on the better loot table.'
      : 'Each dungeon is one enemy type’s lair: seven rooms of its creatures, a rest, then its boss.'),
    h('div', { class: 'place-list', role: 'radiogroup', 'aria-label': pick.tab === 'raid' ? 'Raids' : 'Dungeons' },
      ...(pick.tab === 'raid' ? RAIDS : DUNGEONS).map(card)),
    h('p', { class: 'place-blurb' }, inst.blurb),
    h('h4', {}, 'Difficulty'),
    h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Difficulty' },
      ...DIFFICULTIES.filter((x) => !inst.difficulties || inst.difficulties.includes(x.id)).map((x) => {
        const locked = !!(difficultyLock(st.tamer.rank, x.id) ?? raidLock(inst, x.id, st.bossClears));
        return chip(`${cleared(x.id) ? '✓ ' : locked ? '🔒 ' : ''}${x.name}`, x.id === pick.difficulty, () => { pick.difficulty = x.id; rerender(); }, locked);
      })),
    h('p', { class: 'hint' },
      `Levels ${d.levels[0]}–${d.levels[1]} · ${d.enemies[0]}–${d.enemies[1]} enemies · party up to ${d.partyCap}${st.unlocks.partySize < d.partyCap ? ` (you can field ${st.unlocks.partySize})` : ''} · ${d.gridCols}-column grid${d.rules?.doomDamagePct ? ` · Doom deals ${d.rules.doomDamagePct}% HP instead of fainting` : ''}`),
    affix && h('p', { class: 'hint' }, h('span', { class: 'muted' }, 'This week: '), h('strong', {}, affix.name), ` · ${affix.description}`),
    ...inst.types.map(bossCard),
    h('p', { class: 'muted small' },
      `First clear of each boss: ${d.firstClear}${clearsHere ? ' (cleared)' : ''} · Moonstones: ${MOONSTONES.firstClear[pick.difficulty]} first clear, ${MOONSTONES.dailyBoss[pick.difficulty]} per boss kill (${MOONSTONES.dailyBossKills} a day)`),
    h('p', { class: 'small' }, h('span', { class: 'muted' }, 'Banners this week: '),
      h('strong', {}, `★ ${blueprint(f.epic).name}`), ' · ', h('strong', {}, `★ ${legendaryDef(f.legendary).name}`), ' ',
      h('button', { class: 'small-btn', onclick: () => { denView.tab = 'banners'; nav.go('den'); } }, `☾ ${st.banners.moonstones}`)),
    h('div', { class: 'panel toggles' },
      toggle('Duo', `2 creatures, ${-DUO.enemyDelta} fewer enemy per fight, lower levels, weaker bosses. Clears count`, pick.duo, (v) => { pick.duo = v; rerender(); }),
      toggle('Auto-repeat', 'keep climbing after the boss: each lap is a new, tougher set of rooms with only the odd rest stop, until a wipe', pick.autoRepeat, (v) => { pick.autoRepeat = v; })),
    h('div', { class: 'start-row' },
      h('span', { class: count > cap ? 'loss' : 'muted' }, `Party ${count}/${cap}`),
      h('button', { class: 'primary', onclick: start, 'aria-disabled': problem ? 'true' : undefined },
        running ? 'Start (replaces run)' : pick.tab === 'raid' ? 'Enter raid' : 'Enter dungeon')),
    problem && h('p', { class: 'hint warn-text' }, problem),
    h('p', { class: 'hint' },
      `${rooms.length} rooms, one every ${EXPEDITION.encounterMs / 1000} seconds, even with the tab closed (up to 8 hours). ` +
      `${restNames.join(' and ')} ${restNames.length > 1 ? 'are rests that heal' : 'is a rest that heals'} ${EXPEDITION.restHealPct}%.`),
    h('ol', { class: 'room-list small' }, ...rooms.map((r) => h('li', { class: r.kind }, r.kind === 'boss' ? `★ ${r.name}` : r.kind === 'rest' ? `☾ ${r.name}` : r.name))),
  );
}
