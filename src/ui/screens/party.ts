// Party tab: the grid editor. Drag creatures between the Den strip and the grid.
// Tap a placed creature to open its Habit Editor. Tap a benched creature, then
// an empty cell, to place it without dragging.

import { BOND_SIZE, FAMILIES } from '../../data/families';
import { blueprint } from '../../data/registry';
import { displayName } from '../../game/progression';
import type { OwnedCreature } from '../../game/roster';
import { MAX_PRESETS } from '../../game/store';
import { GRID_ROWS, partyWarnings } from '../../game/party';
import { ROLE_ICONS, tokenStyle } from '../art';
import { draggable } from '../components/drag';
import { h, toast } from '../dom';
import type { Nav } from '../nav';

const ROW_NAMES = ['Front', 'Center', 'Back'];
const MAX_COLS = 4;
let selected: string | null = null; // benched creature picked by tap

function token(c: OwnedCreature, extra = ''): HTMLElement {
  const sp = blueprint(c.speciesId);
  const name = displayName(c);
  return h(
    'div',
    { class: `token ${extra}`, dataset: { uid: c.uid }, 'aria-label': `${name}, level ${c.level}, ${sp.subRole}` },
    h('span', { class: 'token-art', style: tokenStyle(c.speciesId) }, sp.name[0]),
    h('span', { class: 'token-name' }, `${name} ${c.level}`),
    h('span', { class: 'token-role', title: sp.role }, ROLE_ICONS[sp.role]),
  );
}

export function partyScreen(nav: Nav): HTMLElement {
  const { store } = nav;
  const st = store.state;
  const u = st.unlocks;

  const drop = (uid: string) => (zone: HTMLElement | null) => {
    if (!zone) return;
    if (zone.dataset.drop === 'bench') {
      store.bench(uid);
      return;
    }
    const row = Number(zone.dataset.row);
    const col = Number(zone.dataset.col);
    const err = store.place(uid, { row, col });
    if (err) toast(err);
  };

  // Grid
  const grid = h('div', { class: 'grid', style: `--cols:${MAX_COLS}` });
  for (let r = 0; r < GRID_ROWS; r++) {
    grid.append(h('div', { class: 'row-label' }, ROW_NAMES[r]));
    for (let c = 0; c < MAX_COLS; c++) {
      const locked = c >= u.gridCols;
      const slot = st.party.find((p) => p.cell.row === r && p.cell.col === c);
      const cell = h('div', {
        class: `cell${locked ? ' locked' : ''}${r === 0 ? ' front' : ''}`,
        dataset: locked ? {} : { drop: 'cell', row: String(r), col: String(c) },
        'aria-label': `${ROW_NAMES[r]} row, column ${c + 1}${locked ? ', locked' : ''}`,
      });
      if (locked) cell.append(h('span', { class: 'lock' }, '🔒'));
      if (slot) {
        const cr = store.creature(slot.uid)!;
        const t = token(cr, 'placed');
        draggable(t, { onTap: () => nav.edit(cr.uid), onDrop: drop(cr.uid) });
        cell.append(t);
      } else if (!locked && selected) {
        cell.classList.add('target');
        cell.addEventListener('click', () => {
          const err = store.place(selected!, { row: r, col: c });
          if (err) toast(err);
          else selected = null;
          nav.go('party');
        });
      }
      grid.append(cell);
    }
  }

  // Den strip (benched creatures)
  const away = new Set(st.den.trips.flatMap((t) => t.uids));
  const benched = st.roster.filter((c) => !st.party.some((p) => p.uid === c.uid) && !away.has(c.uid)).sort((a, b) => b.level - a.level);
  const strip = h('div', { class: 'den-strip', dataset: { drop: 'bench' }, 'aria-label': 'Den: benched creatures' });
  for (const c of benched) {
    const t = token(c, selected === c.uid ? 'selected' : '');
    draggable(t, {
      onTap: () => {
        selected = selected === c.uid ? null : c.uid;
        nav.go('party');
      },
      onDrop: (zone) => {
        selected = null;
        drop(c.uid)(zone);
      },
    });
    strip.append(t);
  }

  const warnings = partyWarnings(st.party, st.roster, u);

  // Family bond: 2 of a family in the party.
  const famCount = new Map<string, number>();
  for (const p of st.party) {
    const f = blueprint(store.creature(p.uid)!.speciesId).family;
    famCount.set(f, (famCount.get(f) ?? 0) + 1);
  }
  const bonds = FAMILIES.filter((f) => (famCount.get(f.id) ?? 0) >= BOND_SIZE);
  const bondNote = bonds.length
    ? h('p', { class: 'bond-note' }, ...bonds.map((f) => h('span', { class: 'badge win' }, `${f.name} bond: ${f.bond}`)))
    : h('p', { class: 'muted small' }, 'Family bond: field 2 creatures of the same family for a small bonus.');

  // Presets
  const presets = h('div', { class: 'presets' },
    h('div', { class: 'den-head' }, h('h2', {}, 'Presets'), h('span', { class: 'muted small' }, `${st.presets.length}/${MAX_PRESETS}`)),
    ...st.presets.map((p, i) => h('div', { class: 'preset' },
      h('span', {}, h('strong', {}, p.name), h('span', { class: 'muted small' }, ` · ${p.party.map((x) => { const c = store.creature(x.uid); return c ? displayName(c) : '?'; }).join(', ')}`)),
      h('button', { class: 'small-btn', onclick: () => { const err = store.loadPreset(i); toast(err ?? `Loaded ${p.name}`); } }, 'Load'),
      h('button', { class: 'small-btn', onclick: () => confirm(`Overwrite “${p.name}” with the current party and habits?`) && toast(store.savePreset(p.name, i) ?? 'Saved') }, 'Save'),
      h('button', { class: 'icon-btn', 'aria-label': `Delete preset ${p.name}`, onclick: () => confirm(`Delete “${p.name}”?`) && store.deletePreset(i) }, '✕'))),
    st.presets.length < MAX_PRESETS && h('button', {
      onclick: () => {
        const name = prompt('Name this preset (party layout and each creature’s habits)', `Preset ${st.presets.length + 1}`);
        if (name !== null) toast(store.savePreset(name) ?? 'Preset saved');
      },
    }, 'Save current party as preset'));
  const full = st.party.length >= u.partySize;

  return h(
    'section',
    { class: 'screen party' },
    h(
      'header',
      { class: 'screen-head' },
      h('h1', {}, 'Party'),
      h('span', { class: `counter${full ? ' full' : ''}`, 'aria-label': 'Party size' }, `${st.party.length}/${u.partySize}`),
    ),
    h('p', { class: 'hint' }, 'Enemies are above the Front row. Drag to place or swap, drag down to bench. Tap a creature to edit its habits.'),
    grid,
    bondNote,
    warnings.length ? h('ul', { class: 'warnings' }, ...warnings.map((w) => h('li', {}, w))) : h('p', { class: 'ok-note' }, 'No warnings.'),
    st.expedition
      ? h(
        'div',
        { class: 'panel cta' },
        h('span', { class: 'small' }, 'An expedition is running with a snapshot of this party. Changes here apply to the next run.'),
        h('button', { onclick: () => nav.go('map') }, 'Map'),
      )
      : h('div', { class: 'controls' }, h('button', { class: 'primary', onclick: () => nav.fight() }, 'Practice fight'), h('button', { onclick: () => nav.go('map') }, 'Expeditions')),
    h(
      'div',
      { class: 'den-head' },
      h('h2', {}, 'Den'),
      h('span', { class: 'muted small' }, selected ? `Tap a cell to place ${blueprint(store.creature(selected)!.speciesId).name}` : `${benched.length} benched`),
    ),
    strip,
    away.size > 0 && h('p', { class: 'muted small' }, `${away.size} out scouting.`),
    presets,
  );
}
