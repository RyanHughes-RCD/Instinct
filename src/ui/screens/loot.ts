// Loot (M9): the gear inventory and runes inside the Den, the item sheet with
// its compare view against every party member, and the gear section of the
// creature card. Equipping from a fresh drop is: Den → Loot → tap the item →
// Equip on the best row (three taps).

import { DUST, GEAR, GEAR_SLOTS, legendaryDef, runeDef, slotDef } from '../../data/gear';
import { moveDef } from '../../data/moves';
import { inParty } from '../../game/den';
import {
  compare, compareScore, equip, formatStat, freshCount, hasSocket, lineValue, markSeen, reroll, runeTargets, salvage, salvageRune,
  salvageValue, socketRune, socketsOf, unequip, unsocketRune, upgrade, upgradeCost, type CompareRow, type GearItem, type RuneItem,
} from '../../game/loot';
import { displayName } from '../../game/progression';
import type { OwnedCreature } from '../../game/roster';
import type { GameState } from '../../game/store';
import { gearIconUrl, tokenStyle } from '../art';
import { openSheet } from '../components/sheet';
import { h, nodes, toast } from '../dom';
import type { Nav } from '../nav';

const RARITY_ORDER = ['legendary', 'rare', 'uncommon', 'common'];

export function rarityTag(item: Pick<GearItem, 'rarity'>): HTMLElement {
  return h('span', { class: `rarity r-${item.rarity}` }, item.rarity);
}

function itemLines(item: GearItem): HTMLElement {
  return h('div', { class: 'item-lines small' },
    ...item.lines.map((l, i) => h('span', { class: i === 0 ? 'main-line' : '' }, formatStat(l.stat, lineValue(l, item.level, i === 0)))));
}

/** A gear icon: the Legendary's own art, else its slot's; `'rune'` for runes. */
export function gearIcon(key: string, big = false): HTMLElement {
  return h('img', { class: `gear-icon${big ? ' big' : ''}`, src: gearIconUrl(key), alt: '', 'aria-hidden': 'true' });
}

const itemIconKey = (item: Pick<GearItem, 'slot' | 'legendary'>): string => item.legendary ?? item.slot;

function itemRow(item: GearItem, onclick: () => void, fresh: boolean): HTMLElement {
  return h('li', {}, h('button', { class: `item-row r-${item.rarity}`, onclick, 'aria-label': `${item.name}, ${item.rarity} ${item.slot}, level ${item.level}` },
    gearIcon(itemIconKey(item)),
    h('span', { class: 'item-main' },
      h('strong', {}, item.name, fresh && h('span', { class: 'badge new' }, 'New')),
      itemLines(item)),
    h('span', { class: 'small muted' }, `Lv ${item.level}`)));
}

/** Who the compare view lists: the party first, then (on request) everyone else. */
function compareUids(st: GameState, all: boolean): string[] {
  const party = st.party.map((p) => p.uid);
  return all ? [...party, ...st.roster.filter((c) => !party.includes(c.uid)).map((c) => c.uid)] : party;
}

function deltaChips(row: CompareRow): HTMLElement {
  if (!row.deltas.length) return h('span', { class: 'muted small' }, 'same stats');
  return h('span', { class: 'deltas' }, ...row.deltas.map((d) => {
    const wasted = row.wasted.includes(d.stat);
    return h('span', { class: `delta ${wasted ? 'wasted' : d.delta > 0 ? 'up' : 'down'}`, title: wasted ? 'This creature can’t use it' : '' },
      `${d.delta > 0 ? '▲' : '▼'} ${formatStat(d.stat, Math.abs(d.delta)).replace('+', '')}${wasted ? ' (unused)' : ''}`);
  }));
}

/**
 * An item's sheet. `uid` set means it is worn by that creature (Unequip,
 * Upgrade and Reroll); otherwise it is in the inventory (compare, Equip, Salvage).
 */
export function openItemSheet(nav: Nav, itemId: string, wornBy?: string): void {
  const body = h('div', { class: 'item-sheet' });
  let showAll = false;
  let close = () => {};
  const find = (): { item: GearItem; uid?: string } | null => {
    const st = nav.store.state;
    const inv = st.loot.items.find((i) => i.id === itemId);
    if (inv) return { item: inv };
    for (const c of st.roster) for (const s of GEAR_SLOTS) if (c.gear?.[s.id]?.id === itemId) return { item: c.gear[s.id]!, uid: c.uid };
    return null;
  };
  const run = (r: GameState | string, ok: string, closeAfter = false) => {
    const err = nav.store.apply(() => r);
    toast(err ?? ok);
    if (!err && closeAfter) close();
    else render();
  };
  const render = () => {
    const st = nav.store.state;
    const at = find();
    if (!at) { close(); return; }
    const { item } = at;
    const owner = at.uid ? nav.store.creature(at.uid) : undefined;
    const leg = item.legendary ? legendaryDef(item.legendary) : null;
    const up = upgradeCost(item);
    const rows = at.uid ? [] : compare(st, item, compareUids(st, showAll)).sort((a, b) => compareScore(b) - compareScore(a));
    const best = rows[0]?.uid;
    body.replaceChildren(...nodes(
      h('div', { class: 'item-head' },
        gearIcon(itemIconKey(item), true),
        h('div', {},
          h('strong', {}, item.name), h('div', { class: 'small' }, rarityTag(item), ` ${slotDef(item.slot).name} · item level ${item.level}`))),
      itemLines(item),
      leg && h('div', { class: 'habit-card legendary' }, h('strong', {}, `★ ${leg.name}`), h('div', { class: 'small' }, leg.text), h('div', { class: 'small muted' }, `Best on: ${leg.bestOn}`)),
      hasSocket(item) && h('p', { class: 'small muted' }, '◇ Rune socket: the wearer can hold one more rune in an ability.'),
      owner && h('p', { class: 'small' }, `Worn by ${displayName(owner)}.`),
      // ---- compare (inventory items)
      !at.uid && h('h4', {}, `Compare · ${slotDef(item.slot).name}`),
      !at.uid && !rows.length && h('p', { class: 'hint' }, 'Nobody in the party yet.'),
      !at.uid && h('ul', { class: 'compare' }, ...rows.map((row) => {
        const c = nav.store.creature(row.uid)!;
        return h('li', { class: row.uid === best && compareScore(row) > 0 ? 'best' : '' },
          h('span', { class: 'token-art', style: tokenStyle(c.speciesId, c.shiny) }),
          h('div', { class: 'compare-info' },
            h('div', {}, h('strong', {}, displayName(c)), h('span', { class: 'muted small' }, ` · ${row.current ? row.current.name : 'empty slot'}`)),
            deltaChips(row)),
          h('button', { class: row.uid === best && compareScore(row) > 0 ? 'primary' : '', onclick: () => run(equip(nav.store.state, item.id, row.uid), `Equipped on ${displayName(c)}`, true) }, 'Equip'));
      })),
      !at.uid && st.roster.length > st.party.length && h('button', { class: 'small-btn', onclick: () => { showAll = !showAll; render(); } }, showAll ? 'Party only' : 'Show benched creatures too'),
      // ---- Dust actions
      h('h4', {}, `Dust · ${st.loot.dust}`),
      h('div', { class: 'controls wrap' },
        at.uid && h('button', { onclick: () => run(unequip(nav.store.state, at.uid!, item.slot), 'Back in the inventory', true) }, 'Unequip'),
        h('button', { disabled: up === null || st.loot.dust < (up ?? 0), onclick: () => run(upgrade(nav.store.state, item.id), `Upgraded to level ${Math.min(GEAR.maxLevel, item.level + DUST.upgradeLevels)}`) },
          up === null ? 'Max level' : `Upgrade +${DUST.upgradeLevels} (${up} Dust)`),
        !at.uid && h('button', {
          class: 'danger',
          onclick: () => (item.rarity !== 'legendary' || confirm(`Salvage ${item.name}? It’s a Legendary.`)) && run(salvage(nav.store.state, item.id), `+${salvageValue(item)} Dust`, true),
        }, `Salvage (+${salvageValue(item)})`)),
      h('div', { class: 'reroll small' }, h('span', { class: 'muted' }, `Reroll a line (${DUST.reroll} Dust): `),
        ...item.lines.map((l, i) => h('button', { class: 'small-btn', disabled: st.loot.dust < DUST.reroll, onclick: () => run(reroll(nav.store.state, item.id, i), 'Rerolled') },
          formatStat(l.stat, lineValue(l, item.level, i === 0))))),
    ));
  };
  render();
  close = openSheet(wornBy ? 'Equipped item' : 'Item', body);
}

/** A rune's sheet: socket it into an ability of a creature with a free socket. */
export function openRuneSheet(nav: Nav, runeId: string): void {
  const body = h('div', { class: 'item-sheet' });
  let close = () => {};
  const render = () => {
    const st = nav.store.state;
    const rune = st.loot.runes.find((x) => x.id === runeId);
    if (!rune) { close(); return; }
    const def = runeDef(rune.rune);
    const holders = [...st.roster].filter((c) => socketsOf(c) > 0).sort((a, b) => Number(inParty(st, b.uid)) - Number(inParty(st, a.uid)));
    body.replaceChildren(...nodes(
      h('div', { class: 'habit-card' }, h('strong', { class: 'with-icon' }, gearIcon('rune'), ` ${def.name} rune`), h('div', { class: 'small' }, def.text)),
      h('h4', {}, 'Socket into an ability'),
      !holders.length && h('p', { class: 'hint' }, 'Sockets come from Rare and Legendary items. Equip one first.'),
      h('ul', { class: 'compare' }, ...holders.map((c) => {
        const used = c.runes ?? [];
        const free = socketsOf(c) - used.length;
        return h('li', {},
          h('span', { class: 'token-art', style: tokenStyle(c.speciesId, c.shiny) }),
          h('div', { class: 'compare-info' },
            h('div', {}, h('strong', {}, displayName(c)), h('span', { class: 'muted small' }, ` · ${free} free socket${free === 1 ? '' : 's'}`)),
            h('div', { class: 'chips wrap' }, ...runeTargets(c).map((m) => {
              const there = used.find((r) => r.move === m);
              return h('button', {
                class: 'chip', disabled: !there && free <= 0,
                onclick: () => {
                  const err = nav.store.apply((s) => socketRune(s, rune.id, c.uid, m));
                  toast(err ?? `${def.name} in ${moveDef(m)?.name ?? m}`);
                  if (!err) close(); else render();
                },
              }, `${moveDef(m)?.name ?? m}${there ? ` (${runeDef(there.rune.rune).name})` : ''}`);
            }))));
      })),
      h('div', { class: 'controls' }, h('button', {
        class: 'danger',
        onclick: () => { const err = nav.store.apply((s) => salvageRune(s, rune.id)); toast(err ?? `+${DUST.rune} Dust`); if (!err) close(); },
      }, `Salvage (+${DUST.rune})`)),
    ));
  };
  render();
  close = openSheet('Rune', body);
}

function runeChip(r: RuneItem, onclick: () => void, fresh: boolean): HTMLElement {
  return h('button', { class: 'chip rune-chip', onclick }, gearIcon('rune'), ` ${runeDef(r.rune).name}`, fresh && h('span', { class: 'badge new' }, 'New'));
}

/** The Loot sub-tab of the Den. Opening it clears the New marks (the rows still show them this time). */
export function lootPanel(nav: Nav): HTMLElement {
  const st = nav.store.state;
  const freshItems = new Set(st.loot.items.filter((i) => i.fresh).map((i) => i.id));
  const freshRunes = new Set(st.loot.runes.filter((x) => x.fresh).map((x) => x.id));
  if (freshCount(st)) queueMicrotask(() => nav.store.load(markSeen(nav.store.state)));
  const items = [...st.loot.items].sort((a, b) =>
    Number(freshItems.has(b.id)) - Number(freshItems.has(a.id)) || RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity) || b.level - a.level);
  return h('div', { class: 'loot' },
    h('div', { class: 'station-head' }, h('strong', {}, `Gear ${st.loot.items.length}/${GEAR.inventoryCap}`), h('span', { class: 'muted small' }, `${st.loot.dust} Dust`)),
    items.length ? h('ul', { class: 'items' }, ...items.map((i) => itemRow(i, () => openItemSheet(nav, i.id), freshItems.has(i.id))))
      : h('p', { class: 'hint' }, `No gear yet. Won fights drop an item ${GEAR.fightChancePct}% of the time and every boss drops one.`),
    h('div', { class: 'station-head' }, h('strong', {}, `Runes ${st.loot.runes.length}/${GEAR.runeCap}`)),
    st.loot.runes.length ? h('div', { class: 'chips wrap' }, ...st.loot.runes.map((r) => runeChip(r, () => openRuneSheet(nav, r.id), freshRunes.has(r.id))))
      : h('p', { class: 'hint' }, 'Runes come from boss chests and scouting trips.'),
    h('p', { class: 'hint' }, 'Salvage unwanted items for Dust; Dust upgrades an item’s level or rerolls one line. When the inventory is full, the weakest items salvage themselves.'));
}

/** The gear section of the creature card: three slots and the socketed runes. */
export function gearSection(nav: Nav, c: OwnedCreature, rerender: () => void, closeCard: () => void): HTMLElement {
  const st = nav.store.state;
  const sockets = socketsOf(c);
  return h('div', { class: 'gear-section' },
    h('h4', {}, 'Gear'),
    h('div', { class: 'gear-slots' }, ...GEAR_SLOTS.map((s) => {
      const it = c.gear?.[s.id];
      const spare = st.loot.items.filter((i) => i.slot === s.id).length;
      return h('button', {
        class: `gear-slot ${it ? `r-${it.rarity}` : 'empty'}`,
        onclick: () => {
          if (it) openItemSheet(nav, it.id, c.uid);
          else if (spare) { closeCard(); denView.tab = 'loot'; nav.go('den'); }
          else toast(`No ${s.name.toLowerCase()} in the inventory`);
        },
      }, gearIcon(it ? itemIconKey(it) : s.id), h('span', { class: 'small' }, it ? `${it.name} · ${it.level}` : `${s.name}${spare ? ` (${spare})` : ''}`));
    })),
    sockets > 0 && h('div', { class: 'small' }, `Runes ${(c.runes ?? []).length}/${sockets}: `,
      ...(c.runes ?? []).map((r) => h('button', {
        class: 'chip', title: 'Unsocket',
        onclick: () => { const err = nav.store.apply((s2) => unsocketRune(s2, c.uid, r.move)); toast(err ?? 'Rune back in the inventory'); rerender(); },
      }, `◆ ${runeDef(r.rune.rune).name} → ${moveDef(r.move)?.name ?? r.move} ✕`)),
      !(c.runes ?? []).length && h('span', { class: 'muted' }, 'socket one from Den → Loot')));
}

/** Which Den sub-tab shows (not saved). Other screens set it before going to the Den. */
export const denView: { tab: 'den' | 'loot' | 'banners' } = { tab: 'den' };
