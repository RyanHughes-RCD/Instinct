// Tamer tab: Seeds, boss clears, save export/import and reset. The unlock
// steppers are dev controls until M5 derives them from rank and boss clears.

import { DIFFICULTIES, ENEMY_TYPES } from '../../data/expeditions';
import { blueprint } from '../../data/registry';
import { UNLOCK_STAGES } from '../../data/unlocks';
import { exportSave, fromSave, importSave, toSave } from '../../game/save';
import { MAX_STAGE } from '../../game/unlocks';
import { openSheet } from '../components/sheet';
import { h, toast } from '../dom';
import type { Nav } from '../nav';

function exportSheet(nav: Nav): void {
  const text = exportSave(toSave({ ...nav.store.state, lastSeenAt: nav.now() }));
  const area = h('textarea', { class: 'save-text', readOnly: true, rows: 6, value: text, 'aria-label': 'Save string' });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Save copied');
    } catch {
      area.select();
      toast('Select all and copy the text');
    }
  };
  openSheet('Export save', h('div', {}, h('p', { class: 'hint' }, 'Copy this text and import it on another device.'), area,
    h('div', { class: 'controls' }, h('button', { class: 'primary', onclick: copy }, 'Copy'))));
}

function importSheet(nav: Nav): void {
  const area = h('textarea', { class: 'save-text', rows: 6, placeholder: 'Paste a save string', 'aria-label': 'Save string' });
  const err = h('p', { class: 'hint warn-text', 'aria-live': 'polite' });
  const load = () => {
    const r = importSave(area.value);
    if (!r.ok) {
      err.textContent = r.error;
      return;
    }
    if (!confirm('Replace your current game with this save?')) return;
    nav.store.load(fromSave(r.save, nav.store.state.fightId));
    close();
    toast('Save imported');
    nav.go(nav.store.state.expedition ? 'expedition' : 'party');
  };
  const close = openSheet('Import save', h('div', {}, h('p', { class: 'hint' }, 'This replaces your current game. Expedition progress continues from the saved run.'), area, err,
    h('div', { class: 'controls' }, h('button', { class: 'primary', onclick: load }, 'Import'))));
}

export function tamerScreen(nav: Nav): HTMLElement {
  const { store } = nav;
  const u = store.state.unlocks;
  const stepper = (label: string, value: number, min: number, max: number, set: (n: number) => void) =>
    h(
      'div',
      { class: 'stepper' },
      h('span', {}, label),
      h('button', { class: 'icon-btn', 'aria-label': `Lower ${label}`, disabled: value <= min, onclick: () => set(value - 1) }, '−'),
      h('strong', { 'aria-live': 'polite' }, String(value)),
      h('button', { class: 'icon-btn', 'aria-label': `Raise ${label}`, disabled: value >= max, onclick: () => set(value + 1) }, '+'),
    );

  return h(
    'section',
    { class: 'screen tamer' },
    h('header', { class: 'screen-head' }, h('h1', {}, 'Tamer'), h('span', { class: 'muted small' }, `${store.state.tamer.seeds} Seeds`)),
    h('h4', {}, 'Boss clears'),
    h(
      'ul',
      { class: 'clears panel' },
      ...ENEMY_TYPES.filter((t) => t.mvp).map((t) => {
        const have = store.state.bossClears[t.bossId] ?? [];
        return h('li', {}, h('span', {}, blueprint(t.bossId).name),
          h('span', { class: 'small' }, ...DIFFICULTIES.map((d) => h('span', { class: have.includes(d.id) ? 'win' : 'muted' }, ` ${have.includes(d.id) ? '✓' : '·'} ${d.name}`))));
      }),
    ),
    h('h4', {}, 'Save'),
    h(
      'div',
      { class: 'controls' },
      h('button', { onclick: () => exportSheet(nav) }, 'Export'),
      h('button', { onclick: () => importSheet(nav) }, 'Import'),
      h('button', { onclick: () => confirm('Start over? This deletes your save, including Seeds and any running expedition.') && store.reset(nav.now()) }, 'Reset'),
    ),
    h('h4', {}, 'Dev controls (until progression in M5)'),
    h(
      'div',
      { class: 'panel' },
      stepper('Unlock stage', u.stage, 1, MAX_STAGE, (n) => store.setUnlocks({ ...u, stage: n })),
      stepper('Party size', u.partySize, 2, 5, (n) => store.setUnlocks({ ...u, partySize: n })),
      stepper('Grid columns', u.gridCols, 3, 4, (n) => store.setUnlocks({ ...u, gridCols: n as 3 | 4 })),
    ),
    h(
      'ol',
      { class: 'stages' },
      ...UNLOCK_STAGES.map((s) =>
        h(
          'li',
          { class: s.stage <= u.stage ? 'unlocked' : 'locked' },
          h('strong', {}, `${s.stage <= u.stage ? '✓' : '🔒'} ${s.name}`),
          h('span', { class: 'muted small' }, ` · ${s.unlockedBy} · ${[...s.actions, ...s.effects].join(', ')}`),
        ),
      ),
    ),
    h(
      'div',
      { class: 'controls' },
      h('a', { class: 'btn', href: '#debug' }, 'Sim debug page'),
    ),
  );
}

export function placeholderScreen(title: string, text: string): HTMLElement {
  return h('section', { class: 'screen' }, h('header', { class: 'screen-head' }, h('h1', {}, title)), h('p', { class: 'hint' }, text));
}
