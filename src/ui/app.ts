// App shell: bottom tab bar, current screen, the Habit Editor overlay, saving,
// and the 1-second expedition clock with offline catch-up.

import { MAX_OFFLINE_ENCOUNTERS, dueCount, encounterLabel, expeditionReplay, isOver } from '../game/expedition';
import { Saver, loadGame } from '../game/persistence';
import { Store, type ProgressSummary } from '../game/store';
import { openSheet } from './components/sheet';
import { h, toast } from './dom';
import type { Nav, Tab } from './nav';
import { expeditionScreen, runFight } from './screens/expedition';
import { habitEditorScreen } from './screens/habitEditor';
import { mapScreen } from './screens/map';
import { partyScreen } from './screens/party';
import { closeReplay, hasReplay, openReplay, replayScreen } from './screens/replay';
import { placeholderScreen, tamerScreen } from './screens/tamer';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'expedition', label: 'Expedition', icon: '⚔' },
  { id: 'party', label: 'Party', icon: '▦' },
  { id: 'den', label: 'Den', icon: '⌂' },
  { id: 'map', label: 'Map', icon: '⛰' },
  { id: 'tamer', label: 'Tamer', icon: '✦' },
];

/** Away this long (with a run going) and you get the "While you were away" summary. */
const SUMMARY_AFTER_MS = 2 * 60 * 1000;
/** Show the "Catching up…" overlay when at least this many encounters are due. */
const OVERLAY_AT = 8;

function fmtAway(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const hrs = Math.floor(m / 60);
  return `${hrs} h ${m % 60} min`;
}

export function showSummary(nav: Nav, s: ProgressSummary): void {
  const e = nav.store.state.expedition;
  const fights = s.results.filter((r) => r.kind !== 'rest');
  const rests = s.results.length - fights.length;
  const body = h(
    'div',
    { class: 'summary' },
    h(
      'ul',
      { class: 'summary-list' },
      h('li', {}, h('strong', {}, String(s.results.length)), ` encounters resolved (${s.wins} won${rests ? `, ${rests} rest stop${rests > 1 ? 's' : ''}` : ''})`),
      s.runsCompleted > 0 && h('li', {}, h('strong', {}, String(s.runsCompleted)), ` run${s.runsCompleted > 1 ? 's' : ''} completed`),
      h('li', {}, h('strong', { class: 'win' }, `+${s.seeds}`), ' Seeds'),
      ...s.newClears.map((c) => h('li', { class: 'win' }, `First ${c} boss clear!`)),
      s.wiped && e?.wipedOn !== undefined && h('li', { class: 'loss' }, `Wiped on ${encounterLabel(e.wipedOn)}`),
      s.completed && h('li', { class: 'win' }, 'Run complete'),
      s.capped && h('li', { class: 'muted' }, `Offline progress is capped at 8 hours (${MAX_OFFLINE_ENCOUNTERS} encounters).`),
    ),
    h(
      'div',
      { class: 'controls' },
      s.wiped && e && h('button', {
        class: 'primary',
        onclick: () => {
          close();
          const src = expeditionReplay(e, 'wipe');
          if (src) nav.replay(src);
          else nav.go('expedition');
        },
      }, 'View replay'),
      h('button', { class: s.wiped ? '' : 'primary', onclick: () => { close(); nav.go('expedition'); } }, s.wiped ? 'Expedition' : 'Watch'),
    ),
  );
  const close = openSheet(`While you were away · ${fmtAway(s.awayMs)}`, body);
}

export function mountApp(root: HTMLElement): void {
  const storage = window.localStorage;
  const loaded = loadGame(storage, Date.now());
  const store = new Store(loaded.state);
  const saver = new Saver(store, storage);
  if (loaded.error) setTimeout(() => toast(`Couldn’t read your save (${loaded.error}); a backup was kept and a new game started.`), 300);

  let tab: Tab = store.state.expedition ? 'expedition' : 'party';
  let editing: string | null = null;
  const main = h('main', { class: 'app-main' });
  const bar = h('nav', { class: 'tabbar', 'aria-label': 'Main' });

  const nav: Nav = {
    store,
    now: () => Date.now(),
    go(t) {
      tab = t;
      editing = null;
      closeReplay();
      render();
    },
    replay(src) {
      editing = null;
      openReplay(src);
      render();
      window.scrollTo(0, 0);
    },
    closeReplay() {
      closeReplay();
      render();
    },
    rerender() {
      render();
    },
    edit(uid) {
      editing = uid;
      render();
    },
    fight() {
      tab = 'expedition';
      editing = null;
      render();
      const err = runFight(nav);
      if (err) toast(err);
      render();
    },
  };

  const render = () => {
    const y = editing ? null : window.scrollY;
    let screen: HTMLElement;
    if (hasReplay()) screen = replayScreen(nav);
    else if (editing) screen = habitEditorScreen(nav, editing);
    else if (tab === 'expedition') screen = expeditionScreen(nav);
    else if (tab === 'party') screen = partyScreen(nav);
    else if (tab === 'tamer') screen = tamerScreen(nav);
    else if (tab === 'map') screen = mapScreen(nav);
    else screen = placeholderScreen('Den', 'The Den, stations and the collection arrive in M5. For now every MVP species is in the Party tab’s Den strip.');
    main.replaceChildren(screen);
    if (y !== null) window.scrollTo(0, y);
    bar.replaceChildren(
      ...TABS.map((t) =>
        h(
          'button',
          { class: 'tab', 'aria-current': t.id === tab && !editing && !hasReplay() ? 'page' : undefined, onclick: () => nav.go(t.id) },
          h('span', { class: 'tab-icon', 'aria-hidden': 'true' }, t.icon),
          h('span', { class: 'tab-label' }, t.label),
        ),
      ),
    );
  };

  /**
   * Resolve everything that is due. After a long absence this shows the
   * "Catching up…" overlay first (so it paints) and the summary after.
   */
  let busy = false;
  const advance = (fromAway: boolean) => {
    if (busy) return;
    const e = store.state.expedition;
    const awayMs = Date.now() - store.state.lastSeenAt;
    const due = e && !isOver(e) ? dueCount(e, Date.now()) - e.resolved : 0;
    const run = () => {
      const s = store.tick(Date.now());
      if (fromAway && awayMs >= SUMMARY_AFTER_MS && s.results.length > 0) showSummary(nav, s);
      if (s.results.length) saver.flush();
    };
    if (due >= OVERLAY_AT) {
      busy = true;
      const overlay = h('div', { class: 'catchup', role: 'status' }, h('div', { class: 'spinner' }), `Catching up… ${Math.min(due, MAX_OFFLINE_ENCOUNTERS)} encounters`);
      document.body.append(overlay);
      setTimeout(() => {
        try {
          run();
        } finally {
          overlay.remove();
          busy = false;
        }
      }, 50);
    } else {
      run();
    }
  };

  store.subscribe(render);
  root.replaceChildren(main, bar);
  render();
  advance(true);

  setInterval(() => {
    if (document.visibilityState === 'visible') advance(false);
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      store.tick(Date.now());
      saver.flush();
    } else {
      advance(true);
    }
  });
  window.addEventListener('pagehide', () => {
    store.tick(Date.now());
    saver.flush();
  });
}
