// Bottom sheet used by every picker.

import { h } from '../dom';

export function openSheet(title: string, body: HTMLElement, onClose?: () => void): () => void {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    onClose?.();
    root.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => root.remove(), 200);
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  const root = h(
    'div',
    { class: 'sheet-root' },
    h('div', { class: 'sheet-backdrop', onclick: close }),
    h(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': title },
      h('div', { class: 'sheet-head' }, h('h3', {}, title), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '✕')),
      h('div', { class: 'sheet-body' }, body),
    ),
  );
  document.body.append(root);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => root.classList.add('open'));
  return close;
}
