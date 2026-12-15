// Tamer tab: rank and XP, rank milestones, the Unlock track, the Unlock Shop,
// boss clears, save export/import and reset, and dev tools.

import { CONDITIONS } from '../../data/conditions';
import { DIFFICULTIES, ENEMY_TYPES, difficulty } from '../../data/expeditions';
import { TARGETS } from '../../data/targets';
import { actionLabel } from '../../game/habitRules';
import { RANK_MILESTONES, STAGE_REQUIREMENTS } from '../../data/progression';
import { blueprint } from '../../data/registry';
import { SHOP_ITEMS, UNLOCK_STAGES } from '../../data/unlocks';
import { devAddSeeds, devClear, devLoot, devRankUp, sandboxState } from '../../game/dev';
import { rankProgress, shopOpen } from '../../game/progression';
import { exportSave, fromSave, importSave, toSave } from '../../game/save';
import { setSound, soundOn } from '../sound';
import { setThemePref, themePref, type ThemePref } from '../theme';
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

let devOpen = false;

/** A condition, target or action id as the player reads it. */
function pieceLabel(id: string): string {
  const c = CONDITIONS.find((x) => x.id === id);
  if (c) return c.label;
  const t = TARGETS.find((x) => x.id === id);
  if (t) return t.label;
  return actionLabel(id);
}

export function tamerScreen(nav: Nav): HTMLElement {
  const { store } = nav;
  const st = store.state;
  const u = st.unlocks;
  const prog = rankProgress(st.tamer.xp);
  const pct = prog.need ? Math.round((100 * prog.into) / prog.need) : 100;
  const apply = (f: (s: typeof st) => typeof st) => store.load(f(store.state));

  const stageReq = (stage: number) => {
    const r = STAGE_REQUIREMENTS[stage];
    if (!r || (!r.rank && !r.bossClear)) return 'Start';
    return r.bossClear ? `First ${difficulty(r.bossClear).name} boss clear` : `Tamer rank ${r.rank}`;
  };

  return h(
    'section',
    { class: 'screen tamer' },
    h('header', { class: 'screen-head' }, h('h1', {}, 'Tamer'), h('span', { class: 'muted small' }, `${st.tamer.seeds} Seeds`)),
    h(
      'div',
      { class: 'panel rank' },
      h('div', { class: 'rank-head' }, h('strong', {}, `Rank ${prog.rank}`), h('span', { class: 'muted small' }, prog.need ? `${prog.into}/${prog.need} XP to rank ${prog.rank + 1}` : 'Max rank')),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', { style: `width:${pct}%` })),
      h('p', { class: 'muted small' }, `Tamer XP comes from boss kills, first boss clears and first catches. Party ${u.partySize} · ${u.gridCols}-column grid · Unlock stage ${u.stage}.`),
    ),
    h('h4', {}, 'Rank milestones'),
    h(
      'ul',
      { class: 'milestones' },
      ...RANK_MILESTONES.map((m) => {
        const reached = st.tamer.rank >= m.rank;
        const pending = reached && m.partySize && st.unlocks.partySize < m.partySize.size;
        return h('li', { class: reached ? 'unlocked' : 'locked' },
          h('strong', {}, `${reached ? '✓' : '·'} Rank ${m.rank}`), h('span', { class: 'small' }, ` ${m.text}`),
          pending && h('span', { class: 'warn-text small' }, ` · needs the first ${difficulty(m.partySize!.needsClear).name} clear`));
      }),
    ),
    h('h4', {}, 'Unlock track'),
    h(
      'ol',
      { class: 'stages' },
      ...UNLOCK_STAGES.map((s) =>
        h(
          'li',
          { class: s.stage <= u.stage ? 'unlocked' : 'locked' },
          h('strong', {}, `${s.stage <= u.stage ? '✓' : '🔒'} ${s.name}`),
          h('span', { class: 'muted small' }, ` · ${stageReq(s.stage)} · ${[...s.actions, ...s.effects].join(', ')}`),
        ),
      ),
    ),
    (u.extra?.length ?? 0) > 0 && h('p', { class: 'small' }, h('span', { class: 'muted' }, 'Unlocked early: '), (u.extra ?? []).map(pieceLabel).join(', ')),
    h('h4', {}, 'Unlock Shop'),
    shopOpen(st.tamer.rank)
      ? h(
        'ul',
        { class: 'shop' },
        ...SHOP_ITEMS.map((item) => {
          const owned = st.shop.includes(item.id);
          return h('li', { class: 'panel shop-item' },
            h('div', {}, h('strong', {}, item.name), h('div', { class: 'muted small' }, item.text)),
            owned ? h('span', { class: 'win small' }, 'Owned')
              : h('button', {
                disabled: st.tamer.seeds < item.cost,
                onclick: () => { const err = store.buyShop(item.id); toast(err ?? `${item.name} unlocked`); },
              }, `${item.cost} Seeds`));
        }),
      )
      : h('p', { class: 'hint' }, 'Opens at tamer rank 2.'),
    h('h4', {}, 'Boss clears'),
    h(
      'ul',
      { class: 'clears panel' },
      ...ENEMY_TYPES.filter((t) => t.mvp).map((t) => {
        const have = st.bossClears[t.bossId] ?? [];
        return h('li', {}, h('span', {}, blueprint(t.bossId).name),
          h('span', { class: 'small' }, ...DIFFICULTIES.map((d) => h('span', { class: have.includes(d.id) ? 'win' : 'muted' }, ` ${have.includes(d.id) ? '✓' : '·'} ${d.name}`))));
      }),
    ),
    h('h4', {}, 'Settings'),
    h('label', { class: 'toggle' },
      h('input', { type: 'checkbox', checked: soundOn(), onchange: (e: Event) => setSound((e.target as HTMLInputElement).checked) }),
      ' Sound effects'),
    h('div', { class: 'theme-row' }, h('span', {}, 'Theme'),
      h('div', { class: 'segs', role: 'group', 'aria-label': 'Theme' },
        ...(['auto', 'light', 'dark'] as ThemePref[]).map((p) => h('button', {
          class: 'seg', 'aria-pressed': String(themePref() === p),
          onclick: () => { setThemePref(p); nav.rerender(); },
        }, p === 'auto' ? 'Auto' : p === 'light' ? 'Light' : 'Dark')))),
    h('h4', {}, 'Save'),
    h(
      'div',
      { class: 'controls' },
      h('button', { onclick: () => exportSheet(nav) }, 'Export'),
      h('button', { onclick: () => importSheet(nav) }, 'Import'),
      h('button', { onclick: () => confirm('Start over? This deletes your save, including creatures, Seeds and any running expedition.') && store.reset(nav.now()) }, 'Reset'),
    ),
    h(
      'details',
      { class: 'panel dev', open: devOpen, ontoggle: (e: Event) => { devOpen = (e.target as HTMLDetailsElement).open; } },
      h('summary', {}, 'Dev tools'),
      h(
        'div',
        { class: 'controls wrap' },
        h('button', { onclick: () => apply((s) => devAddSeeds(s, 1000)) }, '+1000 Seeds'),
        h('button', { onclick: () => apply(devRankUp) }, 'Rank up'),
        h('button', { onclick: () => apply((s) => devClear(s, 'novice')) }, 'Clear Novice'),
        h('button', { onclick: () => apply((s) => devClear(s, 'veteran')) }, 'Clear Veteran'),
        h('button', { onclick: () => apply((s) => devClear(s, 'heroic')) }, 'Clear Heroic'),
        h('button', { onclick: () => apply(devLoot) }, 'Gear + Moonstones'),
        h('button', { onclick: () => confirm('Replace your game with the sandbox (every species at level 12)?') && store.load(sandboxState(nav.now())) }, 'Load sandbox'),
        h('a', { class: 'btn', href: '#debug' }, 'Sim debug page'),
      ),
    ),
  );
}

export function placeholderScreen(title: string, text: string): HTMLElement {
  return h('section', { class: 'screen' }, h('header', { class: 'screen-head' }, h('h1', {}, title)), h('p', { class: 'hint' }, text));
}
