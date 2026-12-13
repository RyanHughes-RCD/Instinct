// Party tab: the grid editor. Drag creatures between the Den strip and the grid.
// Tap a placed creature to open its Habit Editor. Tap a benched creature, then
// an empty cell, to place it without dragging.

import { blueprint } from '../../data/registry';
import { GRID_ROWS, partyWarnings } from '../../game/party';
import { ROLE_ICONS, tokenStyle } from '../art';
import { draggable } from '../components/drag';
import { h, toast } from '../dom';
import type { Nav } from '../nav';

const ROW_NAMES = ['Front', 'Center', 'Back'];
const MAX_COLS = 4;
let selected: string | null = null; // benched creature picked by tap

function token(uid: string, speciesId: string, extra = ''): HTMLElement {
  const sp = blueprint(speciesId);
  return h(
    'div',
    { class: `token ${extra}`, dataset: { uid }, 'aria-label': `${sp.name}, ${sp.subRole}` },
    h('span', { class: 'token-art', style: tokenStyle(speciesId) }, sp.name[0]),
    h('span', { class: 'token-name' }, sp.name),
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
        const t = token(cr.uid, cr.speciesId, 'placed');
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
  const benched = st.roster.filter((c) => !st.party.some((p) => p.uid === c.uid));
  const strip = h('div', { class: 'den-strip', dataset: { drop: 'bench' }, 'aria-label': 'Den: benched creatures' });
  for (const c of benched) {
    const t = token(c.uid, c.speciesId, selected === c.uid ? 'selected' : '');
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
  );
}
