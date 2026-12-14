// Saving the store to localStorage: debounced to once per 2 seconds, plus an
// immediate flush when the page is hidden. Storage and timers are injected so
// tests can drive it.

import { SAVE_KEY, fromSave, parseSave, serialize, toSave } from './save';
import { initialState, type GameState, type Store } from './store';

export const SAVE_DEBOUNCE_MS = 2000;

export type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type LoadResult = { state: GameState; fresh: boolean; error?: string };

/** Load the save, or start a new game. A damaged save is kept under a backup key. */
export function loadGame(storage: KV, now: number): LoadResult {
  const text = storage.getItem(SAVE_KEY);
  if (!text) return { state: initialState(now), fresh: true };
  const r = parseSave(text);
  if (r.ok) return { state: fromSave(r.save), fresh: false };
  storage.setItem(`${SAVE_KEY}-broken`, text);
  return { state: initialState(now), fresh: true, error: r.error };
}

export function writeGame(storage: KV, state: GameState): void {
  storage.setItem(SAVE_KEY, serialize(toSave(state)));
}

export class Saver {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private unsub: () => void;

  constructor(
    private store: Store,
    private storage: KV,
    // Wrapped: calling the bare globals as methods of this object throws "Illegal invocation" in browsers.
    private schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout> = (fn, ms) => setTimeout(fn, ms),
    private cancel: (t: ReturnType<typeof setTimeout>) => void = (t) => clearTimeout(t),
  ) {
    this.unsub = store.subscribe(() => this.request());
  }

  /** Save within 2 seconds; repeated requests inside the window collapse into one write. */
  request(): void {
    if (this.timer !== null) return;
    this.timer = this.schedule(() => {
      this.timer = null;
      this.flush();
    }, SAVE_DEBOUNCE_MS);
  }

  flush(): void {
    if (this.timer !== null) {
      this.cancel(this.timer);
      this.timer = null;
    }
    try {
      writeGame(this.storage, this.store.state);
    } catch {
      // Storage full or blocked (private mode): keep playing without saving.
    }
  }

  dispose(): void {
    this.unsub();
    if (this.timer !== null) this.cancel(this.timer);
  }
}
