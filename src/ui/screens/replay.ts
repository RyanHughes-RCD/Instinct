// Replay screen: scrub the timeline, tap a creature to see which habit fired
// and why the others were skipped, ask "Why?" on a faint, edit habits and
// re-sim from here, compare outcomes, and apply the fix to the team.

import { blueprint } from '../../data/registry';
import type { Habit } from '../../data/types';
import { actionLabel, conditionLabel, targetLabel } from '../../game/habitRules';
import {
  battleReady, combatantName, faintsOf, habitViewAt, markersOf, outcomeText, playReplay, resim, snapshotFor,
  stateForEvent, whyFaint, type ReplayRun, type ReplaySource,
} from '../../game/replay';
import { formatEvent } from '../../sim/logFormat';
import { BattleView } from '../battleCanvas';
import { openSheet } from '../components/sheet';
import { h, toast } from '../dom';
import type { Nav } from '../nav';
import { editTargetFor, habitListEditor } from './habitEditor';

type Session = {
  src: ReplaySource;
  original: ReplayRun;
  resim: ReplayRun | null;
  showing: 'original' | 'resim';
  /** Edited habit lists by creature uid. */
  draft: Map<string, Habit[]>;
  /** Event index the board shows (-1 = start). */
  at: number;
  selected: string | null;
  why: { uid: string; indices: number[] } | null;
  applied: boolean;
};

const view = new BattleView();
let session: Session | null = null;
let loaded: ReplayRun | null = null;
let speed = 1;

/** Start a replay session for a fight, opened at the first faint on the player's side. */
export function openReplay(src: ReplaySource): void {
  const original = playReplay(src);
  session = { src, original, resim: null, showing: 'original', draft: new Map(), at: -1, selected: null, why: null, applied: false };
  loaded = null;
  // Start on the first faint on the player's side, with that creature selected and "Why?" open.
  const first = faintsOf(original.result).find((f) => src.party.some((p) => p.uid === f.uid));
  if (first) {
    session.at = first.index;
    session.selected = first.uid;
    session.why = { uid: first.uid, indices: whyFaint(original.result, first.uid, first.index) };
  }
}

export function hasReplay(): boolean {
  return session !== null;
}

export function closeReplay(): void {
  view.pause();
  session = null;
  loaded = null;
}

const run = (s: Session): ReplayRun => (s.showing === 'resim' && s.resim ? s.resim : s.original);

function habitText(hb: Habit | null): string {
  if (!hb) return 'Mimic copy';
  return `When ${conditionLabel(hb.condition, hb.param)} → ${targetLabel(hb.target)} → ${actionLabel(hb.action)}`;
}

export function replayScreen(nav: Nav): HTMLElement {
  const s = session!;
  const r = run(s);
  const res = r.result;
  const len = res.log.length;
  const unlocks = nav.store.state.unlocks;

  view.selected = s.selected;
  s.at = Math.min(s.at, len - 1);
  if (loaded !== r) {
    loaded = r;
    view.load(res);
    view.setSpeed(speed);
    view.seek(s.at);
  } else if (!view.isPlaying) {
    view.seek(s.at);
  }

  // ---------- dynamic regions
  const caption = h('div', { class: 'caption', 'aria-live': 'polite' });
  const slider = h('input', {
    type: 'range', min: '-1', max: String(len - 1), step: '1', value: String(s.at), class: 'scrub', 'aria-label': 'Timeline',
    oninput: () => seek(Number(slider.value)),
  });
  const panel = h('div', { class: 'creature-panel' });
  const resimBtn = h('button', { class: 'primary', onclick: () => doResim() });
  const playBtn = h('button', { class: 'icon-btn', 'aria-label': 'Play', onclick: () => togglePlay() }, '▶');

  const refresh = () => {
    const ev = s.at >= 0 ? res.log[s.at] : null;
    caption.textContent = ev ? formatEvent(ev, stateForEvent(r, s.at)) : `Start · ${s.src.title}`;
    slider.value = String(s.at);
    const from = snapshotFor(res, s.at).tick;
    const edits = s.draft.size;
    resimBtn.textContent = `Re-sim from tick ${from}${edits ? ` · ${edits} edited` : ''}`;
    playBtn.textContent = view.isPlaying ? '⏸' : '▶';
    playBtn.setAttribute('aria-label', view.isPlaying ? 'Pause' : 'Play');
    renderPanel();
  };

  const seek = (i: number) => {
    s.at = Math.max(-1, Math.min(len - 1, i));
    view.seek(s.at);
    refresh();
  };

  const togglePlay = () => {
    if (view.isPlaying) view.pause();
    else {
      if (s.at >= len - 1) view.seek(-1);
      view.play();
    }
    refresh();
  };

  view.onEvent = (i) => {
    if (session !== s) return;
    s.at = i;
    refresh();
  };
  view.onEnd = () => refresh();

  const select = (uid: string | null) => {
    s.selected = uid;
    if (s.why && s.why.uid !== uid) s.why = null;
    view.selected = uid;
    view.redraw();
    renderChips();
    refresh();
  };

  view.canvas.onclick = (e: MouseEvent) => {
    const id = view.unitAt(e.clientX, e.clientY);
    if (id) select(id === s.selected ? null : id);
  };

  // ---------- creature chips
  const chips = h('div', { class: 'chips who', role: 'radiogroup', 'aria-label': 'Creature' });
  const ids = res.finalState.combatants.map((c) => ({ id: c.id, side: c.side, name: c.name }));
  const renderChips = () => {
    chips.replaceChildren(
      ...ids.map((c) =>
        h('button', {
          class: `chip ${c.side}`, role: 'radio', 'aria-checked': String(c.id === s.selected),
          onclick: () => select(c.id === s.selected ? null : c.id),
        }, `${s.draft.has(c.id) ? '✎ ' : ''}${c.name}`),
      ),
    );
  };
  renderChips();

  // ---------- creature panel
  const isPlayer = (uid: string) => !s.src.readOnly && s.src.party.some((p) => p.uid === uid);
  const renderPanel = () => {
    panel.replaceChildren();
    const uid = s.selected;
    if (!uid) {
      panel.append(h('p', { class: 'hint' }, 'Tap a creature on the board or above to see its habits at this moment.'));
      return;
    }
    const unit = res.frames![s.at + 1].units.find((u) => u.id === uid);
    const hv = habitViewAt(r, uid, s.at);
    const fainted = unit ? !unit.alive : false;
    const head = h(
      'div',
      { class: 'panel-head' },
      h('strong', {}, combatantName(res, uid)),
      h('span', { class: fainted ? 'loss small' : 'muted small' }, unit ? (fainted ? 'Fainted' : `${unit.hp}/${unit.maxHp} HP`) : 'Not on the board yet'),
    );
    panel.append(head);
    if (hv.event) {
      panel.append(h('p', { class: 'small muted turn-line' }, `Last turn: tick ${hv.event.tick}`, ' ',
        h('button', { class: 'link', onclick: () => seek(hv.eventIndex!) }, 'go to turn')));
    } else {
      panel.append(h('p', { class: 'small muted' }, 'Hasn’t acted yet.'));
    }
    const rows = h('ol', { class: 'habit-rows' });
    for (const row of hv.rows) {
      const mark = row.state === 'fired' ? '✓' : row.state === 'skipped' ? '✗' : '·';
      rows.append(
        h(
          'li',
          { class: `habit-row ${row.state}${row.habit && !row.habit.enabled ? ' off' : ''}` },
          h('span', { class: 'mark', 'aria-hidden': 'true' }, mark),
          h(
            'div',
            {},
            h('div', { class: 'small' }, h('strong', {}, row.instinct ? 'Instinct ' : `Habit ${row.index + 1} `),
              row.habit && !row.habit.enabled ? h('span', { class: 'muted' }, '(off) ') : null, habitText(row.habit)),
            row.state === 'fired' ? h('div', { class: 'small win' }, 'Fired') : null,
            row.state === 'skipped' && row.reason ? h('div', { class: 'small reason' }, row.reason) : null,
          ),
        ),
      );
    }
    if (!hv.rows.length) rows.append(h('li', { class: 'muted small' }, 'No habits: it always uses its default action.'));
    panel.append(rows);
    if (hv.usedDefault) panel.append(h('p', { class: 'small warn-text' }, 'No habit matched, so it used its default action.'));

    const actions = h('div', { class: 'controls' });
    if (fainted || faintsOf(res).some((f) => f.uid === uid && f.index <= s.at)) {
      actions.append(h('button', {
        onclick: () => {
          const f = faintsOf(res).filter((x) => x.uid === uid && x.index <= Math.max(s.at, 0)).at(-1);
          const upTo = f ? f.index : s.at;
          s.why = { uid, indices: whyFaint(res, uid, upTo) };
          refresh();
        },
      }, 'Why?'));
    }
    if (isPlayer(uid)) actions.append(h('button', { onclick: () => editHabits(uid) }, s.draft.has(uid) ? 'Edit habits (edited)' : 'Edit habits here'));
    panel.append(actions);

    if (s.why && s.why.uid === uid) {
      const list = h('ol', { class: 'why-list' });
      if (!s.why.indices.length) list.append(h('li', { class: 'small muted' }, 'Nothing damaged it.'));
      for (const i of s.why.indices) {
        list.append(h('li', {}, h('button', { class: 'why-item', onclick: () => seek(i) }, formatEvent(res.log[i], stateForEvent(r, i)))));
      }
      panel.append(h('div', { class: 'why' }, h('h4', {}, `Why did ${combatantName(res, uid)} faint? Last hits:`), list));
    }
  };

  // ---------- editing and re-sim
  const partyFor = (): typeof s.src.party =>
    battleReady(s.src.party.map((p) => ({ ...p, habits: (s.draft.get(p.uid) ?? p.habits).map((x) => ({ ...x })) })), unlocks);

  const editHabits = (uid: string) => {
    const inst = s.src.party.find((p) => p.uid === uid)!;
    const target = editTargetFor(inst, unlocks, () => s.draft.get(uid) ?? inst.habits, (next) => {
      s.draft.set(uid, next.map((x) => ({ ...x })));
      s.applied = false;
    });
    const body = h(
      'div',
      { class: 'replay-edit' },
      h('p', { class: 'hint' }, 'Changes stay in this replay until you apply them to your team.'),
      habitListEditor(target),
      h('div', { class: 'controls' },
        h('button', { class: 'primary', onclick: () => { close(); doResim(); } }, 'Re-sim from here'),
        h('button', { onclick: () => { s.draft.delete(uid); close(); nav.rerender(); } }, 'Undo edits'),
      ),
    );
    const close = openSheet(`${blueprint(inst.speciesId).name}: habits`, body);
    const obs = new MutationObserver(() => {
      if (!body.isConnected) {
        obs.disconnect();
        if (session === s) nav.rerender();
      }
    });
    obs.observe(document.body, { childList: true });
  };

  const doResim = () => {
    // Branch from the run on screen, at the point on screen. "Original" stays for comparison.
    s.resim = resim(s.src, run(s), s.at, partyFor());
    s.showing = 'resim';
    s.at = Math.max(-1, s.resim.prefixLen - 1);
    loaded = null;
    nav.rerender();
    view.play();
  };

  const apply = () => {
    let n = 0;
    for (const [uid, habits] of s.draft) {
      const c = nav.store.creature(uid);
      if (c) {
        // The battle list starts with the Wild Habit, if any: that one stays separate.
        const w = c.wildHabit;
        const own = w && habits[0] && JSON.stringify(habits[0]) === JSON.stringify({ ...w, enabled: habits[0].enabled }) ? habits.slice(1) : habits;
        nav.store.setHabits(uid, own);
        n++;
      }
    }
    s.applied = true;
    toast(n ? `Applied to ${n} creature${n > 1 ? 's' : ''}. Your next fight uses them.` : 'Nothing to apply');
    nav.rerender();
  };

  // ---------- compare box
  let compare: HTMLElement | null = null;
  if (s.resim) {
    const cell = (which: 'original' | 'resim', label: string, rr: ReplayRun) =>
      h('button', {
        class: `compare-cell ${rr.result.winner === 'player' ? 'won' : 'lost'}`, 'aria-pressed': String(s.showing === which),
        onclick: () => {
          s.showing = which;
          s.at = Math.min(s.at, run(s).result.log.length - 1);
          nav.rerender();
        },
      }, h('span', { class: 'small muted' }, label), h('strong', {}, outcomeText(rr.result)));
    compare = h(
      'div',
      { class: 'compare' },
      h('div', { class: 'compare-row' }, cell('original', 'Original', s.original), cell('resim', `Re-sim from tick ${s.resim.fromTick}`, s.resim)),
      s.draft.size > 0 && h('button', { class: s.resim.result.winner === 'player' ? 'primary' : '', disabled: s.applied, onclick: apply },
        s.applied ? 'Applied to your team ✓' : `Apply edited habits to team (${s.draft.size})`),
    );
  }

  // ---------- timeline markers
  const markers = markersOf(res);
  const markLayer = h(
    'div',
    { class: 'marks', 'aria-hidden': 'true' },
    ...markers.map((m) => h('span', { class: `mark-${m.kind}`, style: `left:${((m.index + 1) / Math.max(1, len)) * 100}%` })),
  );
  const markerChips = h(
    'div',
    { class: 'chips markers' },
    ...markers.map((m) =>
      h('button', {
        class: `chip marker ${m.kind}`,
        onclick: () => {
          if (m.kind === 'faint' && m.uid) {
            s.selected = m.uid;
            s.why = { uid: m.uid, indices: whyFaint(res, m.uid, m.index) };
            view.selected = m.uid;
            renderChips();
          }
          seek(m.index);
        },
      }, `t${m.tick} ${m.label}`),
    ),
  );

  const speedBtns = [1, 2, 4].map((n) =>
    h('button', {
      class: 'seg', 'aria-pressed': String(speed === n),
      onclick: () => {
        speed = n;
        view.setSpeed(n);
        speedBtns.forEach((b, i) => b.setAttribute('aria-pressed', String([1, 2, 4][i] === n)));
      },
    }, `${n}×`),
  );

  refresh();

  return h(
    'section',
    { class: 'screen replay' },
    h(
      'header',
      { class: 'screen-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'Close replay', onclick: () => nav.closeReplay() }, '←'),
      h('div', {}, h('h1', {}, 'Replay'), h('div', { class: 'muted small' }, s.src.title)),
      s.src.readOnly
        ? h('span', { class: 'muted small' }, `Sparring preview · ${res.ticks} ticks`)
        : h('span', { class: res.winner === 'player' ? 'win' : 'loss' }, outcomeText(res)),
    ),
    compare,
    h('div', { class: 'battle-wrap' }, view.canvas),
    h('div', { class: 'timeline' }, markLayer, slider),
    h(
      'div',
      { class: 'controls transport' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous event', onclick: () => seek(s.at - 1) }, '◀'),
      playBtn,
      h('button', { class: 'icon-btn', 'aria-label': 'Next event', onclick: () => seek(s.at + 1) }, '▶▏'),
      h('div', { class: 'segs', role: 'group', 'aria-label': 'Speed' }, ...speedBtns),
    ),
    caption,
    markers.length ? markerChips : h('p', { class: 'hint' }, 'No faints, Signals or boss mechanics in this fight.'),
    chips,
    panel,
    !s.src.readOnly && h('div', { class: 'resim-bar' }, resimBtn),
  );
}
