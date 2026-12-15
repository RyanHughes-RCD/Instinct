// Banners (M10): Moonstones, the creature and gear banners with this week's
// featured picks, pity counters, single and 10-pulls, and the results sheet.

import { CREATURE_BANNER, GEAR_BANNER, MOONSTONES, PULL_COST } from '../../data/banners';
import { legendaryDef, runeDef, slotDef } from '../../data/gear';
import { blueprint } from '../../data/registry';
import { featured, pityLeft, pull, weekOf, type BannerId, type PullResult } from '../../game/banners';
import { EXPEDITION } from '../../data/expeditions';
import { tokenStyle } from '../art';
import { openSheet } from '../components/sheet';
import { h, toast } from '../dom';
import type { Nav } from '../nav';
import { fmtLeft } from './den';
import { openItemSheet, rarityTag } from './loot';

function resultRow(nav: Nav, r: PullResult, close: () => void): HTMLElement {
  if (r.kind === 'creature') {
    const sp = blueprint(r.speciesId);
    return h('li', { class: `pull r-${r.rarity}` },
      h('span', { class: 'token-art', style: tokenStyle(r.speciesId) }),
      h('span', {}, h('strong', {}, sp.name), ` `, h('span', { class: `rarity r-${r.rarity}` }, r.rarity), r.featured ? ' ★ featured' : ''),
      h('span', { class: 'muted small' }, r.sold ? 'nest full: sold' : 'egg'));
  }
  if (r.kind === 'rune') {
    return h('li', { class: 'pull' }, h('span', { class: 'slot-icon' }, '◆'), h('span', {}, h('strong', {}, `${runeDef(r.rune.rune).name} rune`)));
  }
  const it = r.item;
  return h('li', { class: `pull r-${it.rarity}` },
    h('span', { class: 'slot-icon' }, slotDef(it.slot).icon),
    h('span', {}, h('strong', {}, it.name), ' ', rarityTag(it), r.featured ? ' ★ featured' : ''),
    h('button', { class: 'small-btn', onclick: () => { close(); openItemSheet(nav, it.id); } }, 'Compare'));
}

function showResults(nav: Nav, banner: BannerId, results: PullResult[]): void {
  const list = h('ul', { class: 'pulls' });
  const close = openSheet(results.length > 1 ? `${results.length} pulls` : 'Pull', h('div', {},
    list,
    h('p', { class: 'hint' }, banner === 'creature' ? 'Eggs wait in the Hatchery and hatch at your catch-up level.' : 'Gear and runes are in Den → Loot.')));
  list.append(...results.map((r) => resultRow(nav, r, close)));
}

export function bannersPanel(nav: Nav): HTMLElement {
  const { store } = nav;
  const st = store.state;
  const now = nav.now();
  const f = featured(now);
  const epic = blueprint(f.epic);
  const leg = legendaryDef(f.legendary);
  const weekEnds = (weekOf(now) + 1) * EXPEDITION.weekMs;
  const doPull = (banner: BannerId, count: 1 | 10) => {
    const r = pull(store.state, banner, count, nav.now());
    if (typeof r === 'string') { toast(r); return; }
    store.load(r.state);
    showResults(nav, banner, r.results);
  };
  const buttons = (banner: BannerId) => h('div', { class: 'controls' },
    h('button', { disabled: st.banners.moonstones < PULL_COST.one, onclick: () => doPull(banner, 1) }, `Pull ×1 (${PULL_COST.one})`),
    h('button', { class: 'primary', disabled: st.banners.moonstones < PULL_COST.ten, onclick: () => doPull(banner, 10) }, `Pull ×10 (${PULL_COST.ten})`));

  return h('div', { class: 'banners' },
    h('div', { class: 'moon-head' },
      h('strong', { class: 'moonstones' }, `☾ ${st.banners.moonstones} Moonstones`),
      h('span', { class: 'muted small' }, `${st.banners.essence} Essence`)),
    h('p', { class: 'small muted' }, `New featured picks in ${fmtLeft(weekEnds - now)}. Pity carries over between weeks.`),
    h('div', { class: 'panel banner-card' },
      h('div', { class: 'station-head' }, h('strong', {}, 'Creature banner'), h('span', { class: 'muted small' }, `Epic within ${pityLeft(st, 'creature')}`)),
      h('div', { class: 'featured' },
        h('span', { class: 'token-art big', style: tokenStyle(f.epic) }),
        h('div', {}, h('div', { class: 'small muted' }, 'Featured Epic'), h('strong', {}, epic.name),
          h('div', { class: 'small' }, epic.passive ? `✦ ${epic.passive.name}: ${epic.passive.text}` : `${epic.role} · ${epic.element}`))),
      h('p', { class: 'small muted' },
        `Common ${CREATURE_BANNER.rates.common}% · Rare ${CREATURE_BANNER.rates.rare}% · Epic ${CREATURE_BANNER.rates.epic}% (half are ${epic.name}). ` +
        `Guaranteed Epic by pull ${CREATURE_BANNER.pity}; after an Epic that isn’t featured, the next one is.${st.banners.creature.guaranteeFeatured ? ` Your next Epic is ${epic.name}.` : ''}`),
      buttons('creature')),
    h('div', { class: 'panel banner-card' },
      h('div', { class: 'station-head' }, h('strong', {}, 'Gear banner'), h('span', { class: 'muted small' }, `Legendary within ${pityLeft(st, 'gear')}`)),
      h('div', { class: 'featured' },
        h('span', { class: 'slot-icon big' }, slotDef(leg.slot).icon),
        h('div', {}, h('div', { class: 'small muted' }, 'Featured Legendary'), h('strong', {}, leg.name), h('div', { class: 'small' }, leg.text))),
      h('p', { class: 'small muted' },
        `Uncommon ${GEAR_BANNER.rates.uncommon}% (some are runes) · Rare ${GEAR_BANNER.rates.rare}% · Legendary ${GEAR_BANNER.rates.legendary}% (half are ${leg.name}). ` +
        `Guaranteed Legendary by pull ${GEAR_BANNER.pity}. Items come at your highest creature’s level.`),
      buttons('gear')),
    h('p', { class: 'hint' },
      `A 10-pull costs ${PULL_COST.ten} instead of ${PULL_COST.one * 10} and always has a Rare or better. ` +
      `Moonstones are earned only by playing: first boss clears (${Object.values(MOONSTONES.firstClear).join(' / ')}), ` +
      `the first ${MOONSTONES.dailyBossKills} boss kills per difficulty each day (${Object.values(MOONSTONES.dailyBoss).join(' / ')}), ` +
      `and ${MOONSTONES.firstCatch} for each new species caught. Release a duplicate creature for Essence, which pays for Attunement.`));
}
