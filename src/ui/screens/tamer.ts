// Tamer tab (M2 stub): set the unlock stage, party size and grid width by hand.
// M5 replaces these controls with real tamer rank and boss clears.

import { UNLOCK_STAGES } from '../../data/unlocks';
import { MAX_STAGE } from '../../game/unlocks';
import { h } from '../dom';
import type { Nav } from '../nav';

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
    h('header', { class: 'screen-head' }, h('h1', {}, 'Tamer'), h('span', { class: 'muted small' }, 'Dev controls until progression (M5)')),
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
      h('button', { onclick: () => confirm('Reset the party, habits and unlocks?') && store.reset() }, 'Reset'),
      h('a', { class: 'btn', href: '#debug' }, 'Sim debug page'),
    ),
  );
}

export function placeholderScreen(title: string, text: string): HTMLElement {
  return h('section', { class: 'screen' }, h('header', { class: 'screen-head' }, h('h1', {}, title)), h('p', { class: 'hint' }, text));
}
