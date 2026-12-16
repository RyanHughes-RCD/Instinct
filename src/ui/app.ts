// App shell: bottom tab bar, current screen, the Habit Editor overlay, saving,
// and the 1-second expedition clock with offline catch-up.

import { STARTERS } from '../data/onboarding';
import { blueprint } from '../data/registry';
import { subRoleDef } from '../data/roles';
import { hasNews } from '../game/advance';
import { MAX_OFFLINE_ENCOUNTERS, dueCount, encounterLabel, expeditionReplay, isOver } from '../game/expedition';
import { currentTip, tipText } from '../game/onboarding';
import { Saver, loadGame } from '../game/persistence';
import { Store, type ProgressSummary } from '../game/store';
import { openSheet } from './components/sheet';
import { showSplash } from './splash';
import { showResults } from './results';
import { runEnded } from '../game/results';
import { h, toast } from './dom';
import type { Nav, Tab } from './nav';
import { expeditionScreen, runFight } from './screens/expedition';
import { habitEditorScreen } from './screens/habitEditor';
import { mapScreen } from './screens/map';
import { partyScreen } from './screens/party';
import { closeReplay, hasReplay, openReplay, replayScreen } from './screens/replay';
import { denScreen, fmtLeft } from './screens/den';
import { tamerScreen } from './screens/tamer';
import { tokenStyle } from './art';
import { initSound, play as playSfx } from './sound';
import { actionLabel } from '../game/habitRules';
import { stageName } from '../game/unlocks';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'expedition', label: 'Run', icon: '⚔' },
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

/** "Emberwyrm → 7, Cragling → 6": the highest level each creature reached. */
function levelUps(s: ProgressSummary): string {
  const best = new Map<string, { name: string; level: number }>();
  for (const l of s.levelUps) best.set(l.uid, { name: l.name, level: Math.max(l.level, best.get(l.uid)?.level ?? 0) });
  return [...best.values()].map((x) => `${x.name} → ${x.level}`).join(', ');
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
      s.results.length > 0 && h('li', {}, h('strong', {}, String(s.results.length)), ` encounters resolved (${s.wins} won${rests ? `, ${rests} rest stop${rests > 1 ? 's' : ''}` : ''})`),
      s.runsCompleted > 0 && h('li', {}, h('strong', {}, String(s.runsCompleted)), ` run${s.runsCompleted > 1 ? 's' : ''} completed`),
      s.seeds > 0 && h('li', {}, h('strong', { class: 'win' }, `+${s.seeds}`), ' Seeds'),
      ...s.newClears.map((c) => h('li', { class: 'win' }, `First ${c} boss clear!`)),
      s.wiped && e?.wipedOn !== undefined && h('li', { class: 'loss' }, `Wiped on ${encounterLabel(e, e.wipedOn)}`),
      s.completed && h('li', { class: 'win' }, 'Run complete'),
      s.ranksGained > 0 && h('li', { class: 'win' }, `Tamer rank ${s.rank}!`),
      s.partySizeAfter > s.partySizeBefore && h('li', { class: 'win' }, `Party size ${s.partySizeAfter} unlocked`),
      s.stageAfter > s.stageBefore && h('li', { class: 'win' }, `Unlocked ${stageName(s.stageAfter)}`),
      s.levelUps.length > 0 && h('li', {}, `Level ups: ${levelUps(s)}`),
      (s.items > 0 || s.runes > 0) && h('li', {}, h('strong', {}, String(s.items + s.runes)), ` new piece${s.items + s.runes > 1 ? 's' : ''} of loot`,
        ...s.legendaries.map((n) => h('span', { class: 'win' }, ` · ★ ${n}`)), ' (Den → Loot)'),
      s.moonstones > 0 && h('li', {}, h('strong', { class: 'win' }, `+${s.moonstones}`), ' Moonstones'),
      s.eggsFound > 0 && h('li', {}, h('strong', {}, String(s.eggsFound)), ` egg${s.eggsFound > 1 ? 's' : ''} found${s.eggsSold ? ` (${s.eggsSold} more sold: the nest is full)` : ''}`),
      ...s.hatched.map((x) => h('li', { class: 'win' }, `${x.name} hatched${x.firstCatch ? ' · first catch!' : ''}`)),
      ...s.scouts.map((x) => h('li', {}, `${x.names.join(' + ')} came back from scouting: +${x.seeds} Seeds${x.eggs.length ? `, ${x.eggs.length} egg${x.eggs.length > 1 ? 's' : ''}` : ''}`)),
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
      h('button', { class: s.wiped ? '' : 'primary', onclick: () => { close(); nav.go('expedition'); } }, s.wiped ? 'See run' : 'Watch'),
    ),
  );
  const close = openSheet(`While you were away · ${fmtAway(s.awayMs)}`, body);
}

export function mountApp(root: HTMLElement): void {
  initSound();
  root.addEventListener('click', (ev) => {
    if ((ev.target as Element).closest?.('button')) playSfx('tap');
  });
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

  const starterScreen = () => h(
    'section',
    { class: 'screen starter' },
    h('header', { class: 'screen-head' }, h('h1', {}, 'Choose your first creature')),
    h('p', { class: 'hint' }, 'Your creatures fight on their own, following habits you write: “When X → target → do Y”. Pick a partner; a sturdy Cragling joins it.'),
    ...STARTERS.map((id) => {
      const sp = blueprint(id);
      return h('button', {
        class: 'panel starter-card',
        onclick: () => {
          const err = store.pickStarter(id, nav.now());
          if (err) toast(err);
          tab = 'party';
          render();
        },
      },
      h('span', { class: 'token-art big', style: tokenStyle(id), role: 'img', 'aria-label': sp.name }),
      h('span', {}, h('strong', {}, sp.name), h('span', { class: 'muted small' }, ` · ${subRoleDef(sp.subRole)?.name ?? sp.subRole} · ${sp.element}`),
        h('span', { class: 'small block' }, `Moves: ${sp.moves.map(actionLabel).join(', ')}`)));
    }),
  );

  const tipBanner = (): HTMLElement | null => {
    const id = currentTip(store.state);
    if (!id) return null;
    const t = tipText(id);
    const e = store.state.expedition;
    const go: Record<string, [string, () => void] | undefined> = {
      start_run: ['Map', () => nav.go('map')],
      fix_fight3: ['Party', () => nav.go('party')],
      first_wipe: e ? ['Open replay', () => { const src = expeditionReplay(e, 'wipe'); if (src) nav.replay(src); }] : undefined,
      first_egg: ['Den', () => nav.go('den')],
      shop_open: ['Tamer', () => nav.go('tamer')],
      veteran_clear: ['Party', () => nav.go('party')],
      novice_clear: ['Party', () => nav.go('party')],
    };
    const action = go[id];
    return h('aside', { class: 'coach', role: 'note' },
      h('strong', {}, t.title), h('p', { class: 'small' }, t.text),
      h('div', { class: 'controls' },
        action && h('button', { class: 'primary', onclick: action[1] }, action[0]),
        h('button', { onclick: () => store.dismissTip(id) }, 'Got it')));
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
    else screen = denScreen(nav);
    const tip = !editing && !hasReplay() ? tipBanner() : null;
    if (!store.state.onboarding.starter) {
      main.replaceChildren(starterScreen());
      bar.replaceChildren();
      return;
    }
    main.replaceChildren(...(tip ? [tip, screen] : [screen]));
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
      // A run that ended while the player was away gets the full results splash.
      if (fromAway && runEnded(s)) showResults(nav, s);
      else if (fromAway && awayMs >= SUMMARY_AFTER_MS && hasNews(s)) showSummary(nav, s);
      else if (s.hatched.length) toast(s.hatched.map((x) => `${x.name} hatched!`).join(' '));
      else if (s.ranksGained) toast(`Tamer rank ${s.rank}!`);
      if (s.hatched.length) playSfx('hatch');
      else if (s.ranksGained) playSfx('levelup');
      else if (s.eggsFound) playSfx('egg');
      if (hasNews(s)) saver.flush();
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
  // The splash first; catching up (and the away summary) after it is dismissed.
  let started = false;
  showSplash(store.state, () => { started = true; advance(true); });

  setInterval(() => {
    if (document.visibilityState !== 'visible' || !started) return;
    advance(false);
    const now = Date.now();
    for (const el of document.querySelectorAll<HTMLElement>('[data-until]')) el.textContent = fmtLeft(Number(el.dataset.until) - now);
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      store.tick(Date.now());
      saver.flush();
    } else if (started) {
      advance(true);
    }
  });
  window.addEventListener('pagehide', () => {
    store.tick(Date.now());
    saver.flush();
  });
}
