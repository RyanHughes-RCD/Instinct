// Light/dark theme. A UI preference kept in localStorage (not the save), like
// sound. "auto" follows the device. The page reads it from <html data-theme>.

export type ThemePref = 'auto' | 'light' | 'dark';
const PREF_KEY = 'instinct.theme';
const BAR = { light: '#c9f4ec', dark: '#102e38' };

let pref: ThemePref = readPref();
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(PREF_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function themePref(): ThemePref {
  return pref;
}

/** The theme in use now: the preference, or the device's under "auto". */
export function activeTheme(): 'light' | 'dark' {
  if (pref !== 'auto') return pref;
  return media?.matches ? 'dark' : 'light';
}

export function applyTheme(): void {
  const t = activeTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[t]);
}

export function setThemePref(p: ThemePref): void {
  pref = p;
  try {
    localStorage.setItem(PREF_KEY, p);
  } catch {
    // Storage blocked: the setting lasts for this visit.
  }
  applyTheme();
}

media?.addEventListener?.('change', () => {
  if (pref === 'auto') applyTheme();
});
