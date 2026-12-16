// Run results splash: when a run ended while the player was away (a wipe or a
// finished run), the next launch shows this after the landing splash, instead
// of the "While you were away" sheet. The party with their level ups, the
// run's progress, and the loot it found.

import { runeDef } from '../data/gear';
import type { ProgressSummary } from '../game/advance';
import { expeditionReplay } from '../game/expedition';
import { runResults } from '../game/results';
import { spriteUrl, sceneUrl } from './art';
import { h } from './dom';
import type { Nav } from './nav';
import { denView, gearIcon, rarityTag } from './screens/loot';

function fmtAway(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

function meter(pct: number, label: string): HTMLElement {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return h('div', { class: 'res-meter', role: 'progressbar', 'aria-label': label, 'aria-valuenow': String(p), 'aria-valuemin': '0', 'aria-valuemax': '100' },
    h('span', { style: `width:${p}%` }));
}

/** Show the results for the run that just ended; `done` runs once it is closed. */
export function showResults(nav: Nav, s: ProgressSummary, done: () => void = () => {}): void {
  const e = nav.store.state.expedition;
  if (!e) return done();
  const r = runResults(nav.store.state, e, s);
  const wiped = r.outcome === 'wiped';

  let gone = false;
  const close = (then?: () => void) => {
    if (gone) return;
    gone = true;
    root.classList.add('leaving');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { root.remove(); then?.(); done(); }, 300);
  };
  const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') close(() => nav.go('expedition')); };

  const party = h('ul', { class: 'res-party' }, ...r.party.map((m, i) => {
    const up = m.level - m.levelFrom;
    return h('li', { class: 'res-member', style: `animation-delay:${(0.15 + i * 0.08).toFixed(2)}s` },
      h('span', { class: 'res-sprite', role: 'img', 'aria-label': m.name, style: `background-image:url(${spriteUrl(m.speciesId, m.shiny)})` }),
      h('span', { class: 'res-member-main' },
        h('strong', {}, m.name),
        up > 0
          ? h('span', { class: 'res-level' }, `Lv ${m.levelFrom} → `, h('b', {}, String(m.level)), h('span', { class: 'res-up' }, ` +${up}`))
          : h('span', { class: 'res-level' }, `Lv ${m.level}`),
        meter(m.xpPct, `${m.name} XP to next level`)),
      h('span', { class: 'res-bond small muted', title: 'Bond' }, `♥ ${m.bond}`));
  }));

  const stats = h('div', { class: 'res-stats' },
    ...r.stats.map((x) => h('div', { class: 'res-stat' }, h('b', {}, x.value), h('span', {}, x.label))));

  const rank = h('div', { class: 'res-rank' },
    h('span', {}, `Tamer rank ${r.rank.rank}`, r.rank.gained > 0 && h('span', { class: 'res-up' }, ` +${r.rank.gained}`)),
    meter(r.rank.pct, 'Tamer rank progress'));

  const loot = r.items.length || r.runes.length
    ? h('ul', { class: 'res-loot' },
      ...r.items.map((it, i) => h('li', { class: `res-item r-${it.rarity}${it.legendary ? ' legendary' : ''}`, style: `animation-delay:${(0.3 + i * 0.05).toFixed(2)}s` },
        gearIcon(it.legendary ?? it.slot, true),
        h('span', { class: 'res-item-name' }, it.name),
        h('span', { class: 'res-item-meta' }, rarityTag(it), ` Lv ${it.level}`))),
      ...r.runes.map((ru, i) => h('li', { class: 'res-item rune', style: `animation-delay:${(0.3 + (r.items.length + i) * 0.05).toFixed(2)}s` },
        gearIcon('rune', true),
        h('span', { class: 'res-item-name' }, runeDef(ru.rune).name),
        h('span', { class: 'res-item-meta small muted' }, 'Rune'))))
    : h('p', { class: 'hint' }, 'No loot this time.');

  const replay = wiped ? expeditionReplay(e, 'wipe') : null;
  const root = h('div', { class: `results ${r.outcome}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Run results' },
    h('div', { class: 'results-scroll' },
      h('header', { class: 'res-banner', style: `background-image:url(${sceneUrl(r.scene)})` },
        h('div', { class: 'res-kicker' }, `While you were away · ${fmtAway(r.awayMs)}`),
        h('h1', {}, wiped ? 'Run over' : 'Victory!'),
        h('div', { class: 'res-place' }, r.place),
        h('div', { class: 'res-headline' }, r.headline)),
      h('h4', {}, 'Party'), party,
      h('h4', {}, 'Progress'), stats, rank,
      r.highlights.length > 0 && h('ul', { class: 'res-highlights' }, ...r.highlights.map((t) => h('li', {}, t))),
      h('h4', {}, `Loot${r.items.length + r.runes.length ? ` · ${r.items.length + r.runes.length}` : ''}`), loot),
    h('div', { class: 'res-actions' },
      replay && h('button', { onclick: () => close(() => nav.replay(replay)) }, 'Replay wipe'),
      (r.items.length > 0 || r.runes.length > 0) && h('button', { onclick: () => close(() => { denView.tab = 'loot'; nav.go('den'); }) }, 'Open loot'),
      h('button', { class: 'primary', onclick: () => close(() => nav.go('expedition')) }, 'Continue')));

  document.body.append(root);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ready')));
}
