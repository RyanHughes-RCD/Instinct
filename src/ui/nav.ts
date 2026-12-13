import type { ReplaySource } from '../game/replay';
import type { Store } from '../game/store';

export type Tab = 'expedition' | 'party' | 'den' | 'map' | 'tamer';

export type Nav = {
  store: Store;
  /** Wall-clock time; the only place the UI reads the clock. */
  now(): number;
  go(tab: Tab): void;
  /** Open the Habit Editor for a creature, or close it with null. */
  edit(uid: string | null): void;
  /** Open the replay screen for a fight. */
  replay(src: ReplaySource): void;
  closeReplay(): void;
  /** Rebuild the current screen. */
  rerender(): void;
  /** Switch to the Expedition tab and run the selected fight. */
  fight(): void;
};
