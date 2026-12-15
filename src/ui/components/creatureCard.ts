// The creature card: level and XP, Bond, habit slots, station, and the
// actions that change a creature (evolve, train, extract, release, edit).

import { ownedSpellCap } from '../../game/loot';
import { attuneWithEssence, essenceAttuneCost, releaseEssence } from '../../game/banners';
import { gearSection } from '../screens/loot';
import { EVOLUTIONS, EVOLVE_LEVEL } from '../../data/evolutions';
import { FAMILIES } from '../../data/families';
import { MAX_BOND, BOND_XP, MAX_LEVEL, xpToNext } from '../../data/progression';
import { blueprint } from '../../data/registry';
import { subRoleDef } from '../../data/roles';
import { SPELLPOWER, autoMoveOf } from '../../data/spellpower';
import {
  assignStation, attune, attuneCostOf, extractWildHabit, inParty, isScouting, release, releaseSeeds, stationDef, stationMembers, stationSlots, trainCost, trainLevel,
} from '../../game/den';
import { canEvolve, displayName, slotInfo } from '../../game/progression';
import { conditionLabel, targetLabel, actionLabel } from '../../game/habitRules';
import { ROLE_ICONS, tokenStyle } from '../art';
import { h, nodes, toast } from '../dom';
import type { Nav } from '../nav';
import { openSheet } from './sheet';

export function bar(pct: number, label: string): HTMLElement {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return h('div', { class: 'bar', role: 'progressbar', 'aria-label': label, 'aria-valuenow': String(p), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', { style: `width:${p}%` }));
}

export function openCreatureCard(nav: Nav, uid: string): void {
  const body = h('div', { class: 'card-sheet' });
  let close = () => {};
  const act = (err: string | null, ok?: string) => {
    if (err) toast(err);
    else if (ok) toast(ok);
    render();
  };
  const render = () => {
    const { store } = nav;
    const st = store.state;
    const c = store.creature(uid);
    if (!c) {
      close();
      return;
    }
    const sp = blueprint(c.speciesId);
    const fam = FAMILIES.find((f) => f.id === sp.family);
    const { slots, cap } = slotInfo(c);
    const xpNeed = c.level >= MAX_LEVEL ? 0 : xpToNext(c.level);
    const bondNext = c.bond >= MAX_BOND ? null : BOND_XP[c.bond + 1];
    const party = inParty(st, uid);
    const scouting = isScouting(st, uid);
    const evo = EVOLUTIONS[c.speciesId];
    const where = party ? 'In the party' : scouting ? 'Out scouting' : c.station ? `At the ${stationDef(c.station).name}` : 'Resting in the Den';

    const stationBtn = (id: 'training' | 'hearth') => {
      const here = c.station === id;
      const full = !here && stationMembers(st, id).length >= stationSlots(st, id);
      return h('button', {
        disabled: party || scouting || full,
        onclick: () => act(errOf(assignStation(store.state, uid, here ? null : id, nav.now()), store)),
      }, here ? `Leave ${stationDef(id).name}` : `${stationDef(id).name}${full ? ' (full)' : ''}`);
    };

    body.replaceChildren(...nodes(
      h('div', { class: 'card-top' },
        h('span', { class: 'token-art big', style: tokenStyle(c.speciesId, c.shiny), role: 'img', 'aria-label': sp.name }),
        h('div', {},
          h('strong', {}, `${displayName(c)}${c.shiny ? ' ✦' : ''}`),
          h('div', { class: 'muted small' }, `${ROLE_ICONS[sp.role]} ${subRoleDef(sp.subRole)?.name ?? sp.subRole} · ${fam?.name ?? sp.family} · ${sp.element} · ${sp.rarity}`),
          h('div', { class: 'small' }, where))),
      h('div', { class: 'stat-row' }, h('span', {}, `Level ${c.level}`), h('span', { class: 'muted small' }, xpNeed ? `${c.xp}/${xpNeed} XP` : 'Max level')),
      bar(xpNeed ? (100 * c.xp) / xpNeed : 100, 'XP'),
      h('div', { class: 'stat-row' }, h('span', {}, `Bond ${c.bond}/${MAX_BOND}`), h('span', { class: 'muted small' }, bondNext === null ? 'Full Bond' : `${c.bondXp}/${bondNext} Bond XP`)),
      bar(bondNext === null ? 100 : (100 * c.bondXp) / bondNext, 'Bond'),
      h('p', { class: 'small' }, `${slots} habit slot${slots > 1 ? 's' : ''} now, up to ${cap} with full Bond${c.slotsLost ? ` (−${c.slotsLost} from extraction)` : ''}. Wins and the Bond Hearth raise Bond.`),
      h('div', { class: 'stat-row' },
        h('span', {}, `Spell capacity ${ownedSpellCap(c)}`),
        h('span', { class: 'muted small' }, `Attunement ${c.attune ?? 0}/${SPELLPOWER.attuneMax}`)),
      h('p', { class: 'small muted' }, `Auto-attack: ${actionLabel(autoMoveOf(sp))} (free). Abilities cost SP, which lasts the whole expedition.`),
      gearSection(nav, c, render, () => close()),
      sp.passive && h('div', { class: 'habit-card' },
        h('strong', {}, `✦ ${sp.passive.name}`),
        h('div', { class: 'small' }, sp.passive.text)),
      c.wildHabit && h('div', { class: 'habit-card wild' },
        h('strong', {}, '✧ Wild Habit'),
        h('div', { class: 'small' }, `${conditionLabel(c.wildHabit.condition, c.wildHabit.param)} → ${targetLabel(c.wildHabit.target)} → ${actionLabel(c.wildHabit.action)}`),
        h('button', {
          onclick: () => {
            if (!confirm('Extract this Wild Habit? Its condition, target and action unlock for every creature. This creature permanently loses a habit slot and its Bond resets to 0.')) return;
            act(errOf(extractWildHabit(store.state, uid), store), 'Wild Habit extracted: its pieces are unlocked');
          },
        }, 'Extract')),
      evo && h('p', { class: 'small' }, c.evolved ? `Evolved: ${evo.text}` : `Evolves at level ${EVOLVE_LEVEL} into ${evo.name}: stats +20%, ${evo.text}`),
      h('div', { class: 'controls wrap' },
        h('button', { class: 'primary', onclick: () => { close(); nav.edit(uid); } }, 'Edit habits'),
        canEvolve(c) && h('button', { class: 'primary', onclick: () => act(store.evolve(uid), `${evo?.name ?? 'It'} evolved!`) }, 'Evolve'),
        (() => {
          const cost = attuneCostOf(c);
          return h('button', {
            disabled: cost === null || st.tamer.seeds < cost,
            onclick: () => act(errOf(attune(store.state, uid), store), 'Attuned: +1 spell capacity'),
          }, cost === null ? 'Fully attuned' : `Attune +1 SC (${cost} Seeds)`);
        })(),
        (() => {
          const cost = essenceAttuneCost(c);
          if (cost === null || !st.banners.essence) return null;
          return h('button', {
            disabled: st.banners.essence < cost,
            onclick: () => act(errOf(attuneWithEssence(store.state, uid), store), 'Attuned: +1 spell capacity'),
          }, `Attune (${cost} Essence)`);
        })(),
        !party && h('button', {
          disabled: c.level >= MAX_LEVEL || st.tamer.seeds < trainCost(c),
          onclick: () => act(errOf(trainLevel(store.state, uid), store)),
        }, `Train +1 level (${trainCost(c)} Seeds)`),
      ),
      h('div', { class: 'controls wrap' }, stationBtn('training'), stationBtn('hearth')),
      h('div', { class: 'controls' },
        h('button', {
          class: 'danger',
          disabled: party || scouting,
          onclick: () => {
            const ess = releaseEssence(store.state, c);
            if (!confirm(`Release ${displayName(c)}? You get ${releaseSeeds(c)} Seeds${ess ? ` and ${ess} Essence (it’s a duplicate)` : ''}; its gear goes back to the inventory. This can’t be undone.`)) return;
            act(errOf(release(store.state, uid), store), 'Released');
          },
        }, `Release (+${releaseSeeds(c)} Seeds${releaseEssence(st, c) ? `, +${releaseEssence(st, c)} Essence` : ''})`)),
    ));
  };
  render();
  // Item and rune sheets open on top of the card; redraw the card when the store changes under it.
  const unsub = nav.store.subscribe(() => render());
  close = openSheet('Creature', body, unsub);
}

/** Apply a rule's result to the store and return its error, if any. */
function errOf(r: ReturnType<typeof release>, store: Nav['store']): string | null {
  return store.apply(() => r);
}
