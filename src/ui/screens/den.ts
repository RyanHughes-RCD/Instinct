// Den tab: the living Den scene, the Hatchery, the stations, capacity and the
// full collection list with filters. Tap any creature to open its card.

import { HATCH_COST, SCOUT_HOURS, SCOUT_MAX_CREATURES, STATIONS, type StationId } from '../../data/den';
import { FAMILIES } from '../../data/families';
import { blueprint } from '../../data/registry';
import type { ElementId, RoleId } from '../../data/types';
import {
  assignStation as assign, capacityCost, discardEgg, expandCapacity, hatchingNow, hatchLevel, inParty, isScouting, startHatch, startScout,
  stationMembers, stationSlots, tripEnds, upgradeStation,
} from '../../game/den';
import { displayName } from '../../game/progression';
import type { OwnedCreature } from '../../game/roster';
import { eggHidden, previewSource, type Egg } from '../../game/wild';
import type { EggTier } from '../../data/wild';
import { ELEMENT_COLORS, ROLE_ICONS, spriteUrl, tokenStyle } from '../art';
import { openCreatureCard } from '../components/creatureCard';
import { openSheet } from '../components/sheet';
import { h, nodes, toast } from '../dom';
import type { Nav } from '../nav';
import { freshCount } from '../../game/loot';
import { bannersPanel } from './banners';
import { denView, lootPanel } from './loot';

// Filters survive re-renders but aren't saved.
const filter: { role: RoleId | null; family: string | null; element: ElementId | null } = { role: null, family: null, element: null };

/** "4 min" / "1 h 5 min" until `t`; the app refreshes [data-until] once a second. */
export function countdown(t: number, now: number): HTMLElement {
  return h('span', { class: 'countdown', dataset: { until: String(t) } }, fmtLeft(t - now));
}
export function fmtLeft(ms: number): string {
  if (ms <= 0) return 'done';
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.ceil(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function hashStr(s: string): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return x >>> 0;
}

function mini(c: OwnedCreature, onclick: () => void, extra = ''): HTMLElement {
  return h('button', { class: `mini ${extra}`, onclick, 'aria-label': `${displayName(c)}, level ${c.level}` },
    h('span', { class: 'token-art', style: tokenStyle(c.speciesId, c.shiny) }),
    h('span', { class: 'small' }, `${displayName(c)} ${c.level}`));
}

/** Pick benched creatures in a sheet. Resolves with the chosen uids. */
function pickCreatures(nav: Nav, title: string, max: number, ok: (c: OwnedCreature) => boolean, done: (uids: string[], extra: number) => void, hours?: number[]): void {
  const st = nav.store.state;
  const pool = st.roster.filter((c) => !inParty(st, c.uid) && !isScouting(st, c.uid) && ok(c)).sort((a, b) => b.level - a.level);
  const chosen = new Set<string>();
  let hrs = hours?.[0] ?? 0;
  const body = h('div', {});
  const render = () => {
    body.replaceChildren(...nodes(
      pool.length ? h('div', { class: 'pick-list' }, ...pool.map((c) => h('button', {
        class: 'chip', role: 'checkbox', 'aria-checked': String(chosen.has(c.uid)),
        onclick: () => {
          if (chosen.has(c.uid)) chosen.delete(c.uid);
          else if (chosen.size < max) chosen.add(c.uid);
          else if (max === 1) { chosen.clear(); chosen.add(c.uid); }
          render();
        },
      }, `${displayName(c)} ${c.level}${c.station ? ` · ${c.station}` : ''}`))) : h('p', { class: 'hint' }, 'No benched creatures are free.'),
      hours && h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Hours' },
        ...hours.map((x) => h('button', { class: 'chip', role: 'radio', 'aria-checked': String(x === hrs), onclick: () => { hrs = x; render(); } }, `${x} h`))),
      h('div', { class: 'controls' }, h('button', { class: 'primary', disabled: !chosen.size, onclick: () => { close(); done([...chosen], hrs); } }, 'Confirm')),
    ));
  };
  render();
  const close = openSheet(title, body);
}

export function denScreen(nav: Nav): HTMLElement {
  const { store } = nav;
  const st = store.state;
  const now = nav.now();
  const apply = (r: ReturnType<typeof upgradeStation>, ok?: string) => {
    const err = store.apply(() => r);
    toast(err ?? ok ?? 'Done');
  };

  // ---- scene: benched creatures wander; same-family creatures cluster.
  const benched = st.roster.filter((c) => !inParty(st, c.uid) && !isScouting(st, c.uid));
  const famIndex = (c: OwnedCreature) => FAMILIES.findIndex((f) => f.id === blueprint(c.speciesId).family);
  const scene = h('div', { class: 'den-scene', 'aria-label': 'The Den' },
    h('span', { class: 'den-fire', 'aria-hidden': 'true' }, '🔥'),
    h('span', { class: 'den-nest', 'aria-hidden': 'true' }, '🪺'),
    !benched.length && h('span', { class: 'den-empty muted small' }, 'Benched creatures rest and play here.'),
    ...benched.slice(0, 18).map((c) => {
      const r = hashStr(c.uid);
      const x = 6 + ((famIndex(c) * 9 + (r % 7)) % 84);
      const y = 40 + (r % 40);
      const dur = 6 + (r % 7);
      const temp = blueprint(c.speciesId).temperament;
      return h('button', {
        class: `wanderer t-${temp}`,
        style: `left:${x}%;top:${y}%;animation-duration:${dur}s;animation-delay:-${r % dur}s;background-image:url(${spriteUrl(c.speciesId, c.shiny)})`,
        'aria-label': `${displayName(c)}, level ${c.level}`,
        onclick: () => openCreatureCard(nav, c.uid),
      });
    }));

  // ---- Hatchery
  const hatchSlots = stationSlots(st, 'hatchery');
  const hatching = hatchingNow(st);
  const tierName = (t: EggTier) => t[0].toUpperCase() + t.slice(1);
  const eggRow = (egg: Egg) => {
    const sp = blueprint(egg.speciesId);
    const busy = egg.hatchAt !== undefined;
    const hidden = eggHidden(egg);
    const eggTier: EggTier = egg.eggRarity ?? (sp.rarity === 'boss' ? 'epic' : sp.rarity);
    const name = hidden ? `${tierName(eggTier)} egg` : `${sp.name}${egg.shiny ? ' ✦' : ''}`;
    const hatchTag = egg.hatchRarity ? `${tierName(egg.hatchRarity)} hatch · ` : '';
    const facts = hidden
      ? `${hatchTag}hatches at Lv ${hatchLevel(st, egg)}${egg.wildHabit ? ' · ✧ Wild Habit' : ''}`
      : `${sp.rarity} · ${hatchTag}hatches at Lv ${hatchLevel(st, egg)}${egg.wildHabit ? ' · ✧ Wild Habit' : ''}${st.bestiary[egg.speciesId]?.caught ? '' : ' · new!'}`;
    return h('li', { class: 'egg' },
      h('span', { class: `egg-art egg-${eggTier}`, style: hidden ? '' : `background:${ELEMENT_COLORS[sp.element]}` }, hidden ? '?' : '🥚'),
      h('div', { class: 'egg-info' },
        h('strong', {}, name),
        h('div', { class: 'muted small' }, facts),
        busy && h('div', { class: 'small' }, 'Hatching · ', countdown(egg.hatchAt!, now))),
      h('div', { class: 'egg-actions' },
        !hidden && h('button', { onclick: () => nav.replay(previewSource(egg)) }, 'Preview'),
        !busy && h('button', {
          class: 'primary',
          disabled: hatching.length >= hatchSlots || st.tamer.seeds < HATCH_COST,
          onclick: () => apply(startHatch(store.state, egg.id, nav.now()), 'Hatching started'),
        }, `Hatch (${HATCH_COST})`),
        !busy && h('button', { class: 'icon-btn', 'aria-label': 'Discard egg', onclick: () => confirm(`Discard the ${name}?`) && store.load(discardEgg(store.state, egg.id)) }, '✕')));
  };

  const upgradeBtn = (id: StationId) => {
    const def = STATIONS.find((s) => s.id === id)!;
    if (stationSlots(st, id) >= def.maxSlots) return null;
    const cost = def.upgradeCost(st.den.slots[id]);
    return h('button', { class: 'small-btn', disabled: st.tamer.seeds < cost, onclick: () => apply(upgradeStation(store.state, id), `${def.name}: +1 slot`) }, `+1 slot (${cost})`);
  };
  const stationHead = (id: StationId, used: number) => {
    const def = STATIONS.find((s) => s.id === id)!;
    return h('div', { class: 'station-head' }, h('strong', {}, def.name), h('span', { class: 'muted small' }, `${used}/${stationSlots(st, id)}`), upgradeBtn(id));
  };

  const memberStation = (id: 'training' | 'hearth') => {
    const def = STATIONS.find((s) => s.id === id)!;
    const members = stationMembers(st, id);
    const free = stationSlots(st, id) - members.length;
    return h('div', { class: 'panel station' },
      stationHead(id, members.length),
      h('p', { class: 'muted small' }, def.text),
      h('div', { class: 'minis' }, ...members.map((c) => mini(c, () => openCreatureCard(nav, c.uid))),
        free > 0 && h('button', {
          class: 'mini add',
          onclick: () => pickCreatures(nav, def.name, free, (c) => c.station !== id, (uids) => {
            for (const u of uids) store.apply((s) => assign(s, u, id, nav.now()));
          }),
        }, '+ Assign')));
  };

  const scoutSlots = stationSlots(st, 'scouting');
  const scouting = h('div', { class: 'panel station' },
    stationHead('scouting', st.den.trips.length),
    h('p', { class: 'muted small' }, STATIONS.find((s) => s.id === 'scouting')!.text),
    h('ul', { class: 'trips' }, ...st.den.trips.map((t) => h('li', {},
      h('span', {}, t.uids.map((u) => { const c = store.creature(u); return c ? displayName(c) : u; }).join(' + ')),
      h('span', { class: 'muted small' }, ` · ${t.hours} h · back in `), countdown(tripEnds(t), now)))),
    st.den.trips.length < scoutSlots && h('button', {
      onclick: () => pickCreatures(nav, 'Send scouts', SCOUT_MAX_CREATURES, () => true, (uids, hours) => {
        const err = store.apply((s) => startScout(s, uids, hours, nav.now()));
        toast(err ?? 'Scouts sent');
      }, SCOUT_HOURS),
    }, 'Send scouts'));

  // ---- collection
  const roles: RoleId[] = ['tank', 'damage', 'support'];
  const elements = [...new Set(st.roster.map((c) => blueprint(c.speciesId).element))].sort();
  const families = [...new Set(st.roster.map((c) => blueprint(c.speciesId).family))].sort();
  const shown = st.roster.filter((c) => {
    const sp = blueprint(c.speciesId);
    return (!filter.role || sp.role === filter.role) && (!filter.family || sp.family === filter.family) && (!filter.element || sp.element === filter.element);
  }).sort((a, b) => b.level - a.level || a.speciesId.localeCompare(b.speciesId));
  const fchip = <T,>(label: string, cur: T | null, v: T, set: (x: T | null) => void) =>
    h('button', { class: 'chip', role: 'radio', 'aria-checked': String(cur === v), onclick: () => { set(cur === v ? null : v); nav.rerender(); } }, label);
  const cost = capacityCost(st);

  const fresh = freshCount(st);
  const subTab = (id: typeof denView.tab, label: string) => h('button', {
    class: 'seg', 'aria-pressed': String(denView.tab === id), onclick: () => { denView.tab = id; nav.rerender(); },
  }, label);
  const head = h('header', { class: 'screen-head' }, h('h1', {}, 'Den'),
    h('div', { class: 'segs', role: 'group', 'aria-label': 'Den view' },
      subTab('den', 'Den'), subTab('loot', fresh ? `Loot (${fresh})` : 'Loot'), subTab('banners', 'Banners')));
  if (denView.tab === 'loot') return h('section', { class: 'screen den' }, head, lootPanel(nav));
  if (denView.tab === 'banners') return h('section', { class: 'screen den' }, head, bannersPanel(nav));
  return h(
    'section',
    { class: 'screen den' },
    head,
    h('p', { class: 'muted small' }, `${st.tamer.seeds} Seeds · ${st.roster.length}/${st.den.capacity} creatures`),
    scene,
    h('div', { class: 'panel station' },
      stationHead('hatchery', hatching.length),
      h('p', { class: 'muted small' }, `Eggs found on expeditions and scouting. Each has an egg rarity (better odds of a rarer creature) and a hatch rarity (a higher hatch level). The creature is a surprise until it hatches (${HATCH_COST} Seeds, 5 min). ${st.eggs.length}/12 eggs.`),
      st.eggs.length ? h('ul', { class: 'eggs' }, ...st.eggs.map(eggRow)) : h('p', { class: 'hint' }, 'No eggs yet: every won fight has a 15% chance to drop one (25% after a boss).'),
      st.roster.length >= st.den.capacity && h('p', { class: 'warn-text small' }, 'The Den is full: hatched eggs wait until there is room.')),
    memberStation('training'),
    memberStation('hearth'),
    scouting,
    h('div', { class: 'panel station' },
      h('div', { class: 'station-head' }, h('strong', {}, 'Den size'), h('span', { class: 'muted small' }, `${st.roster.length}/${st.den.capacity}`),
        cost !== null && h('button', { class: 'small-btn', disabled: st.tamer.seeds < cost, onclick: () => apply(expandCapacity(store.state), 'The Den grew') }, `+10 (${cost})`))),
    h('div', { class: 'den-head' }, h('h2', {}, 'Collection'), h('span', { class: 'muted small' }, `${shown.length} shown`)),
    h('div', { class: 'chips wrap', role: 'radiogroup', 'aria-label': 'Role' }, ...roles.map((r) => fchip(`${ROLE_ICONS[r]} ${r}`, filter.role, r, (x) => { filter.role = x; }))),
    h('div', { class: 'chips wrap', role: 'radiogroup', 'aria-label': 'Family' }, ...families.map((f) => fchip(FAMILIES.find((x) => x.id === f)?.name ?? f, filter.family, f, (x) => { filter.family = x; }))),
    h('div', { class: 'chips wrap', role: 'radiogroup', 'aria-label': 'Element' }, ...elements.map((e) => fchip(e, filter.element, e, (x) => { filter.element = x; }))),
    h('ul', { class: 'collection' }, ...shown.map((c) => {
      const sp = blueprint(c.speciesId);
      const where = inParty(st, c.uid) ? 'party' : isScouting(st, c.uid) ? 'scouting' : c.station ?? '';
      return h('li', {}, h('button', { class: 'coll-row', onclick: () => openCreatureCard(nav, c.uid) },
        h('span', { class: 'token-art', style: tokenStyle(c.speciesId, c.shiny) }),
        h('span', { class: 'coll-name' }, h('strong', {}, `${displayName(c)}${c.shiny ? ' ✦' : ''}${c.wildHabit ? ' ✧' : ''}`),
          h('span', { class: 'muted small' }, ` ${ROLE_ICONS[sp.role]} ${FAMILIES.find((f) => f.id === sp.family)?.name ?? sp.family} · ${sp.element}`)),
        h('span', { class: 'small' }, `Lv ${c.level} · Bond ${c.bond}`),
        where && h('span', { class: 'badge' }, where)));
    })),
  );
}
