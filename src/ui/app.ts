// App shell: bottom tab bar, current screen, and the Habit Editor overlay.

import { Store } from '../game/store';
import { h, toast } from './dom';
import type { Nav, Tab } from './nav';
import { expeditionScreen, runFight } from './screens/expedition';
import { habitEditorScreen } from './screens/habitEditor';
import { partyScreen } from './screens/party';
import { placeholderScreen, tamerScreen } from './screens/tamer';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'expedition', label: 'Expedition', icon: '⚔' },
  { id: 'party', label: 'Party', icon: '▦' },
  { id: 'den', label: 'Den', icon: '⌂' },
  { id: 'map', label: 'Map', icon: '⛰' },
  { id: 'tamer', label: 'Tamer', icon: '✦' },
];

export function mountApp(root: HTMLElement): void {
  const store = new Store();
  let tab: Tab = 'party';
  let editing: string | null = null;
  const main = h('main', { class: 'app-main' });
  const bar = h('nav', { class: 'tabbar', 'aria-label': 'Main' });

  const nav: Nav = {
    store,
    go(t) {
      tab = t;
      editing = null;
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
    if (editing) screen = habitEditorScreen(nav, editing);
    else if (tab === 'expedition') screen = expeditionScreen(nav);
    else if (tab === 'party') screen = partyScreen(nav);
    else if (tab === 'tamer') screen = tamerScreen(nav);
    else if (tab === 'den') screen = placeholderScreen('Den', 'The Den, stations and the collection arrive in M5. For now every MVP species is in the Party tab’s Den strip.');
    else screen = placeholderScreen('Map', 'Expedition types, difficulties and bosses arrive in M3. Practice fights are on the Expedition tab.');
    main.replaceChildren(screen);
    if (y !== null) window.scrollTo(0, y);
    bar.replaceChildren(
      ...TABS.map((t) =>
        h(
          'button',
          { class: 'tab', 'aria-current': t.id === tab && !editing ? 'page' : undefined, onclick: () => nav.go(t.id) },
          h('span', { class: 'tab-icon', 'aria-hidden': 'true' }, t.icon),
          h('span', { class: 'tab-label' }, t.label),
        ),
      ),
    );
  };

  store.subscribe(render);
  root.replaceChildren(main, bar);
  render();
}
