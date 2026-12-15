// Habit Editor: an ordered list of habit cards that read as
// "When [condition] → [target] → [action]". Pickers only offer unlocked,
// role-allowed choices; invalid ones are greyed with a reason; locked ones sit
// at the bottom with what unlocks them.

import { ownedSpellCap } from '../../game/loot';
import { autoMoveOf, knownMoves, moveSpCost } from '../../data/spellpower';
import { CONDITIONS } from '../../data/conditions';
import { FAMILIES } from '../../data/families';
import { moveDef } from '../../data/moves';
import { DUMMY_PARTY, DUMMY_SEED, DUMMY_TICKS } from '../../data/practice';
import { subRoleDef } from '../../data/roles';
import type { Cell, CreatureInstance, Habit } from '../../data/types';
import {
  actionLabel, actionOptions, conditionLabel, conditionOptions, defaultParam, fitTarget, moveDetail, paramChoices,
  targetLabel, targetOptions, validateHabit, type Option,
} from '../../game/habitRules';
import { toInstances } from '../../game/party';
import { slotInfo } from '../../game/progression';
import { actionStage, lockReason, type UnlockState } from '../../game/unlocks';
import { runBattle } from '../../sim/battle';
import { formatEvent } from '../../sim/logFormat';
import { buildHabits, grow, slotsFor, speciesOf } from '../../sim/state';
import { ROLE_ICONS, tokenStyle } from '../art';
import { draggable } from '../components/drag';
import { openSheet } from '../components/sheet';
import { h } from '../dom';
import type { Nav } from '../nav';

function optionList<T extends string>(opts: Option<T>[], current: string | undefined, pick: (id: T) => void): HTMLElement {
  const list = h('div', { class: 'options', role: 'listbox' });
  let lockedHeader = false;
  for (const o of opts) {
    if (o.state === 'locked' && !lockedHeader) {
      lockedHeader = true;
      list.append(h('div', { class: 'options-sep' }, 'Locked'));
    }
    const sub = o.reason ?? o.detail;
    list.append(
      h(
        'button',
        {
          class: `option ${o.state}${o.id === current ? ' current' : ''}`,
          role: 'option',
          'aria-selected': String(o.id === current),
          'aria-disabled': String(o.state !== 'ok'),
          onclick: () => o.state === 'ok' && pick(o.id),
        },
        h('span', { class: 'option-label' }, (o.state === 'locked' ? '🔒 ' : '') + o.label),
        sub ? h('span', { class: 'option-sub' }, sub) : null,
        o.state === 'ok' && o.detail && o.reason ? h('span', { class: 'option-sub' }, o.detail) : null,
      ),
    );
  }
  return list;
}

/** What the habit list editor works on: the roster creature, or a draft copy in the replay. */
export type HabitEditTarget = {
  speciesId: string;
  cell: Cell | null;
  unlocks: UnlockState;
  /** Slots for the creature's own habits (its Instinct takes the rest). */
  ownCap: number;
  instinctCount: number;
  slots: number;
  /** Evolved creatures can have a different Instinct. */
  evolved?: boolean;
  /** Always the latest habits: pickers outlive the render that opened them. */
  get(): Habit[];
  set(next: Habit[]): void;
};

/** An edit target for a battle instance (the replay's draft habits). */
export function editTargetFor(
  inst: CreatureInstance, unlocks: UnlockState, get: () => Habit[], set: (next: Habit[]) => void,
): HabitEditTarget {
  const { instinctCount } = buildHabits(inst);
  const slots = slotsFor(inst);
  return { speciesId: inst.speciesId, cell: inst.cell, unlocks, ownCap: slots - instinctCount, instinctCount, slots, evolved: inst.evolved, get, set };
}

/** Instinct card, habit cards with pickers, reorder and delete, and the Add button. */
export function habitListEditor(t: HabitEditTarget): HTMLElement {
  const root = h('div', { class: 'habit-editor' });
  const render = () => root.replaceChildren(...buildHabitList(t, (next) => {
    t.set(next);
    render();
  }));
  render();
  return root;
}

function buildHabitList(t: HabitEditTarget, save: (next: Habit[]) => void): HTMLElement[] {
  const { unlocks: u, cell, ownCap, instinctCount, slots } = t;
  const sp = speciesOf({ speciesId: t.speciesId, evolved: t.evolved });
  const cr = { speciesId: t.speciesId };
  const habits = t.get().slice(0, ownCap);
  const latest = () => t.get().slice(0, ownCap);
  const update = (i: number, patch: Partial<Habit>) => save(latest().map((x, j) => (j === i ? { ...x, ...patch } : x)));

  // ---- pickers
  const pickCondition = (i: number) => {
    const hb = latest()[i];
    const def = CONDITIONS.find((c) => c.id === hb.condition)!;
    const body = h('div', {});
    let close = () => {};
    if (def.param) {
      body.append(h('h4', {}, 'Value'));
      const grid = h('div', { class: 'param-grid' });
      for (const o of paramChoices(def, u)) {
        grid.append(
          h(
            'button',
            {
              class: `chip${String(hb.param) === o.id ? ' current' : ''}${o.state !== 'ok' ? ' locked' : ''}`,
              'aria-disabled': String(o.state !== 'ok'),
              title: o.reason ?? o.detail ?? '',
              onclick: () => {
                if (o.state !== 'ok') return;
                update(i, { param: def.param === 'status' || def.param === 'signal' ? o.id : Number(o.id) });
                close();
              },
            },
            (o.state === 'locked' ? '🔒 ' : '') + o.label,
          ),
        );
      }
      body.append(grid, h('h4', {}, 'Condition'));
    }
    body.append(
      optionList(conditionOptions(u), hb.condition, (id) => {
        const nd = CONDITIONS.find((c) => c.id === id)!;
        close();
        update(i, { condition: id, param: id === hb.condition ? hb.param : defaultParam(nd) });
        if (nd.param && id !== hb.condition) requestAnimationFrame(() => pickCondition(i));
      }),
    );
    close = openSheet('When…', body);
  };

  const pickTarget = (i: number) => {
    const hb = latest()[i];
    let close = () => {};
    close = openSheet(
      'Target',
      optionList(targetOptions(hb, u), hb.target, (id) => {
        update(i, { target: id });
        close();
      }),
    );
  };

  const pickAction = (i: number) => {
    const hb = latest()[i];
    let close = () => {};
    close = openSheet(
      'Action',
      optionList(actionOptions(cr.speciesId, cell, u), hb.action, (id) => {
        const next = { ...hb, action: id };
        update(i, { action: id, target: fitTarget(next, u) });
        close();
      }),
    );
  };

  // ---- cards
  const list = h('div', { class: 'habit-list' });
  const sentence = (hb: Habit, i: number | null) => {
    const part = (text: string, onclick: (() => void) | null, label: string) =>
      h('button', { class: 'part', disabled: !onclick, onclick: onclick ?? undefined, 'aria-label': `${label}: ${text}` }, text);
    return h(
      'div',
      { class: 'sentence' },
      h('span', { class: 'kw' }, 'When'),
      part(conditionLabel(hb.condition, hb.param), i === null ? null : () => pickCondition(i), 'Condition'),
      h('span', { class: 'arrow' }, '→'),
      part(targetLabel(hb.target), i === null ? null : () => pickTarget(i), 'Target'),
      h('span', { class: 'arrow' }, '→'),
      part(actionLabel(hb.action), i === null ? null : () => pickAction(i), 'Action'),
    );
  };

  if (sp.instinct) {
    list.append(
      h(
        'div',
        { class: 'habit-card instinct' },
        h('div', { class: 'card-top' }, h('span', { class: 'lock-icon', 'aria-hidden': 'true' }, '🔒'), h('strong', {}, 'Instinct'), h('span', { class: 'muted small' }, 'pinned, always checked first')),
        sentence(sp.instinct, null),
      ),
    );
  }

  const cards: HTMLElement[] = [];
  let dropIndex = -1;
  habits.forEach((hb, i) => {
    const problems = validateHabit(cr.speciesId, cell, hb, u);
    const handle = h('button', { class: 'handle', 'aria-label': `Drag to reorder habit ${i + 1}` }, '⠿');
    const card = h(
      'div',
      { class: `habit-card${hb.enabled ? '' : ' disabled'}${problems.length ? ' invalid' : ''}` },
      h(
        'div',
        { class: 'card-top' },
        handle,
        h('strong', {}, `Habit ${i + 1 + instinctCount}`),
        h('span', { class: 'spacer' }),
        h(
          'label',
          { class: 'switch' },
          h('input', { type: 'checkbox', checked: hb.enabled, onchange: () => update(i, { enabled: !hb.enabled }), 'aria-label': 'Enabled' }),
          h('span', { class: 'slider' }),
        ),
        h('button', { class: 'icon-btn', 'aria-label': `Delete habit ${i + 1}`, onclick: () => save(habits.filter((_, j) => j !== i)) }, '✕'),
      ),
      sentence(hb, i),
      problems.length ? h('ul', { class: 'problems' }, ...problems.map((p) => h('li', {}, p))) : null,
    );
    draggable(handle, {
      axis: 'y',
      ghost: () => card.cloneNode(true) as HTMLElement,
      onMove: (_x, y) => {
        dropIndex = cards.length;
        for (let k = 0; k < cards.length; k++) {
          const r = cards[k].getBoundingClientRect();
          if (y < r.top + r.height / 2) {
            dropIndex = k;
            break;
          }
        }
        cards.forEach((c, k) => {
          c.classList.toggle('insert-before', k === dropIndex && k !== i && k !== i + 1);
          c.classList.toggle('insert-after', dropIndex === cards.length && k === cards.length - 1 && i !== cards.length - 1);
        });
      },
      onDrop: () => {
        cards.forEach((c) => c.classList.remove('insert-before', 'insert-after'));
        if (dropIndex < 0) return;
        const next = [...habits];
        const [moved] = next.splice(i, 1);
        next.splice(dropIndex > i ? dropIndex - 1 : dropIndex, 0, moved);
        save(next);
      },
    });
    cards.push(card);
    list.append(card);
  });

  const canAdd = habits.length < ownCap;
  const firstMove = knownMoves(sp).find((m) => !lockReason(actionStage(m), u, m) && moveDef(m)?.side === 'enemy') ?? 'guard';
  const addBtn = h(
    'button',
    {
      class: 'add-habit',
      disabled: !canAdd,
      onclick: () => {
        const nh: Habit = { condition: 'always', target: 'nearest_enemy', action: firstMove, enabled: true };
        save([...habits, { ...nh, target: fitTarget(nh, u) }]);
      },
    },
    canAdd ? '+ Add habit' : `All ${slots} slots used`,
  );

  return [list, addBtn];
}

export function habitEditorScreen(nav: Nav, uid: string): HTMLElement {
  const { store } = nav;
  const st = store.state;
  const u = st.unlocks;
  const cr = store.creature(uid)!;
  const sp = speciesOf(cr);
  const slot = st.party.find((p) => p.uid === uid);
  const cell = slot?.cell ?? null;
  const inst = {
    uid, speciesId: cr.speciesId, level: cr.level, bond: cr.bond, evolved: cr.evolved, slotsLost: cr.slotsLost,
    habits: cr.habits, cell: cell ?? { row: 0, col: 0 },
  };
  const { instinctCount } = buildHabits(inst);
  const { slots, cap: slotCap } = slotInfo(cr);
  // A Wild Habit takes one of the creature's slots.
  const wild = cr.wildHabit ? 1 : 0;
  const ownCap = Math.max(0, slots - instinctCount - wild);
  const habits = cr.habits.slice(0, ownCap);
  const editor = habitListEditor({
    speciesId: cr.speciesId, cell, unlocks: u, ownCap, instinctCount, slots, evolved: cr.evolved,
    get: () => store.creature(uid)!.habits,
    set: (next) => store.setHabits(uid, next),
  });
  const wildCard = cr.wildHabit && h(
    'div',
    { class: 'habit-card wild' },
    h('div', { class: 'card-top' }, h('span', { 'aria-hidden': 'true' }, '✧'), h('strong', {}, 'Wild Habit'),
      h('span', { class: 'muted small' }, 'caught with it · checked first · works even if locked')),
    h('div', { class: 'sentence' },
      h('span', { class: 'kw' }, 'When'), h('span', { class: 'part' }, conditionLabel(cr.wildHabit.condition, cr.wildHabit.param)),
      h('span', { class: 'arrow' }, '→'), h('span', { class: 'part' }, targetLabel(cr.wildHabit.target)),
      h('span', { class: 'arrow' }, '→'), h('span', { class: 'part' }, actionLabel(cr.wildHabit.action))),
    h('p', { class: 'muted small' }, 'Extract it in the Den to unlock its pieces for every creature (this one loses a slot and its Bond).'),
  );

  // ---- Test
  const test = () => {
    const party = slot ? toInstances(st.party, st.roster, st.unlocks) : [{ ...inst, cell: { row: 0, col: 1 }, habits: habits.map((x) => ({ ...x })) }];
    const r = runBattle(party, DUMMY_PARTY, DUMMY_SEED, { maxTicks: DUMMY_TICKS });
    const mine = r.log.filter((e) => e.actorId === uid);
    const dealt = mine.flatMap((e) => e.results).filter((x) => x.targetId !== uid && x.hpDelta < 0).reduce((a, x) => a - x.hpDelta, 0);
    const counts = new Map<string, number>();
    for (const e of mine) {
      const key = e.habitIndex === null ? 'Default' : e.habitIndex < instinctCount ? 'Instinct' : `Habit ${e.habitIndex + 1}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const body = h(
      'div',
      { class: 'test-result' },
      h('p', {}, `${slot ? 'Your party' : `${sp.name} alone`} vs 2 training dummies for ${DUMMY_TICKS} ticks.`),
      h('p', {}, h('strong', {}, `${sp.name}: ${mine.length} turns, ${dealt} damage dealt.`)),
      h('p', { class: 'muted' }, [...counts].map(([k, n]) => `${k} ×${n}`).join(' · ') || 'No turns'),
      h('pre', { class: 'log' }, mine.slice(0, 30).map((e) => formatEvent(e, r.finalState)).join('\n') || '—'),
    );
    openSheet(`Test: ${sp.name}`, body);
  };

  // ---- creature card
  const role = subRoleDef(sp.subRole);
  const fam = FAMILIES.find((f) => f.id === sp.family);
  const moves = h(
    'ul',
    { class: 'moves' },
    ...knownMoves(sp).map((m) => {
      const lock = lockReason(actionStage(m), u, m);
      const price = m === autoMoveOf(sp) ? 'Auto-attack, free' : `${moveSpCost(m)} SP`;
      return h('li', { class: lock ? 'locked' : '' }, h('strong', {}, (lock ? '🔒 ' : '') + actionLabel(m)), h('span', { class: 'muted small' }, ` ${price} · ${lock ?? moveDetail(m)}`));
    }),
  );
  const stat = (k: 'hp' | 'atk' | 'mag' | 'def' | 'spd') => `${k.toUpperCase()} ${grow(sp.stats[k], cr.level)}`;


  return h(
    'section',
    { class: 'screen editor' },
    h(
      'header',
      { class: 'screen-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'Back to party', onclick: () => nav.edit(null) }, '←'),
      h('span', { class: 'token-art big', style: tokenStyle(cr.speciesId), role: 'img', 'aria-label': sp.name }),
      h('div', {}, h('h1', {}, sp.name), h('div', { class: 'muted small' }, `${ROLE_ICONS[sp.role]} ${role?.name} · ${sp.element} · Lv ${cr.level}`)),
    ),
    h(
      'div',
      { class: 'creature-card' },
      h('div', { class: 'small' }, `${cap(sp.temperament)} · ${fam?.name ?? sp.family}${sp.mind ? ` · Mind: ${cap(sp.mind)}` : ''} · ${habits.length + instinctCount + wild}/${slots} slots (Bond ${cr.bond} · max ${slotCap})`),
      h('div', { class: 'muted small' }, ['hp', 'atk', 'mag', 'def', 'spd'].map((k) => stat(k as 'hp')).join(' · ')),
      h('div', { class: 'muted small' }, `Spell capacity ${ownedSpellCap(cr)} · Passive: ${role?.passive}`),
      sp.passive && h('div', { class: 'small' }, `✦ ${sp.passive.name}: ${sp.passive.text}`),
      moves,
      cell ? null : h('div', { class: 'note' }, 'Not in the party. Back-row checks are skipped until it is placed.'),
    ),
    wildCard,
    editor,
    h('div', { class: 'controls' }, h('button', { class: 'primary', onclick: test }, 'Test'), h('button', { onclick: () => nav.fight() }, 'Fight')),
  );
}

function cap(s: string): string {
  return s[0].toUpperCase() + s.slice(1);
}
