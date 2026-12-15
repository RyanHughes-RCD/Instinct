// Landing splash: a light seafoam sky with the creatures hopping on a hill.
// Shown on each launch; a tap (or Enter/Space) opens the game. The player's
// own creatures come first, then the rest of the catchable species, so a new
// save still sees who is out there.

import { SPECIES } from '../data/species';
import { BANNER_SPECIES } from '../data/banners';
import type { GameState } from '../game/store';
import { spriteUrl } from './art';
import { h } from './dom';

const CREW = 12;

function crewFor(st: GameState): { id: string; shiny: boolean }[] {
  const out: { id: string; shiny: boolean }[] = [];
  const seen = new Set<string>();
  for (const c of [...st.roster].sort((a, b) => b.level - a.level)) {
    if (seen.has(c.speciesId)) continue;
    seen.add(c.speciesId);
    out.push({ id: c.speciesId, shiny: !!c.shiny });
  }
  // Fill with catchable species in a fixed, varied order.
  const pool = BANNER_SPECIES.filter((id) => SPECIES.some((s) => s.id === id));
  for (let i = 0; out.length < CREW && i < pool.length; i++) {
    const id = pool[(i * 7) % pool.length];
    if (!seen.has(id)) { seen.add(id); out.push({ id, shiny: false }); }
  }
  return out.slice(0, CREW);
}

/** Show the splash; `done` runs once it is dismissed. */
export function showSplash(st: GameState, done: () => void): void {
  const crew = crewFor(st);
  const spots = crew.map((c, i) => {
    // Two staggered rows along the hill, the back row smaller and higher.
    const back = i % 2 === 1;
    const col = Math.floor(i / 2);
    const cols = Math.ceil(crew.length / 2);
    const left = 4 + (col + (back ? 0.5 : 0)) * (85 / cols);
    const bottom = (back ? 21 : 8) + ((i * 5) % 3) * 1.2;
    const size = back ? 54 : 64;
    return h('span', {
      style: `left:${left}%;bottom:${bottom}vh;width:${size}px;height:${size}px;background-image:url(${spriteUrl(c.id, c.shiny)});animation-delay:${(i * 0.06).toFixed(2)}s, ${(0.5 + (i % 5) * 0.23).toFixed(2)}s;z-index:${back ? 1 : 2}`,
    });
  });
  let gone = false;
  const close = () => {
    if (gone) return;
    gone = true;
    root.classList.add('leaving');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { root.remove(); done(); }, 300);
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') close(); };
  const root = h('div', { class: 'splash', role: 'dialog', 'aria-label': 'Instinct', onclick: close },
    h('div', { class: 'splash-sun', 'aria-hidden': 'true' }),
    h('div', { class: 'splash-title' }, 'INSTINCT'),
    h('div', { class: 'splash-sub' }, 'train their habits · watch them fight'),
    h('button', { class: 'primary splash-cta', onclick: (e: Event) => { e.stopPropagation(); close(); } }, st.roster.length ? 'Tap to continue' : 'Tap to start'),
    h('div', { class: 'splash-hill back', 'aria-hidden': 'true' }),
    h('div', { class: 'splash-hill front', 'aria-hidden': 'true' }),
    h('div', { class: 'splash-crew', 'aria-hidden': 'true' }, ...spots),
    h('div', { class: 'splash-foot' }, st.roster.length ? `${st.roster.length} creatures in your Den` : `${new Set(BANNER_SPECIES).size} creatures to find`));
  document.body.append(root);
  document.addEventListener('keydown', onKey);
  // Start the hop-in once the sprites are likely decoded.
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ready')));
}
