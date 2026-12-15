import './style.css';
import { mountBehemothDebug } from './debug/behemothPage';
import { mountApp } from './ui/app';
import { applyTheme } from './ui/theme';

applyTheme();

const root = document.getElementById('app')!;

function route(): void {
  if (location.hash === '#debug') {
    document.body.classList.add('debug');
    mountBehemothDebug(root);
  } else {
    document.body.classList.remove('debug');
    mountApp(root);
  }
}

window.addEventListener('hashchange', route);
route();

// Offline support and "Add to Home Screen" (production builds only, so dev
// servers never serve stale files).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Not supported here (e.g. a private window): the game still works online.
    });
  });
}
