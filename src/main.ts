import './style.css';
import { mountBehemothDebug } from './debug/behemothPage';
import { mountApp } from './ui/app';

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
