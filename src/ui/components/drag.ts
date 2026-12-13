// Pointer-based drag and drop that works the same for touch and mouse.
// A press that moves less than the threshold counts as a tap.

const THRESHOLD = 8;

export type DragOpts = {
  /** Called on a tap (no drag). */
  onTap?: () => void;
  /** Called with the drop zone element under the pointer (closest [data-drop]), or null. */
  onDrop?: (zone: HTMLElement | null) => void;
  /** Called while dragging with the zone under the pointer. */
  onOver?: (zone: HTMLElement | null) => void;
  /** Build the ghost that follows the pointer; defaults to a clone of the element. */
  ghost?: () => HTMLElement;
  /** Restrict movement to the vertical axis (for list reordering). */
  axis?: 'y';
  onMove?: (x: number, y: number) => void;
};

export function draggable(el: HTMLElement, opts: DragOpts): void {
  el.addEventListener('pointerdown', (down) => {
    if (down.button !== 0) return;
    const sx = down.clientX;
    const sy = down.clientY;
    let dragging = false;
    let ghost: HTMLElement | null = null;
    let over: HTMLElement | null = null;
    const rect = el.getBoundingClientRect();
    const offX = sx - rect.left;
    const offY = sy - rect.top;

    const zoneAt = (x: number, y: number): HTMLElement | null => {
      const t = document.elementFromPoint(x, y) as HTMLElement | null;
      return (t?.closest('[data-drop]') as HTMLElement | null) ?? null;
    };

    const move = (e: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < THRESHOLD) return;
        dragging = true;
        el.setPointerCapture(down.pointerId);
        ghost = opts.ghost ? opts.ghost() : (el.cloneNode(true) as HTMLElement);
        ghost.classList.add('drag-ghost');
        ghost.style.width = `${rect.width}px`;
        ghost.style.height = `${rect.height}px`;
        document.body.append(ghost);
        el.classList.add('drag-source');
      }
      e.preventDefault();
      const x = opts.axis === 'y' ? rect.left + offX : e.clientX;
      ghost!.style.transform = `translate(${x - offX}px, ${e.clientY - offY}px)`;
      opts.onMove?.(e.clientX, e.clientY);
      const z = zoneAt(e.clientX, e.clientY);
      if (z !== over) {
        over?.classList.remove('drop-over');
        over = z;
        over?.classList.add('drop-over');
        opts.onOver?.(over);
      }
    };

    const up = (e: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!dragging) {
        opts.onTap?.();
        return;
      }
      over?.classList.remove('drop-over');
      ghost?.remove();
      el.classList.remove('drag-source');
      opts.onDrop?.(zoneAt(e.clientX, e.clientY));
    };

    const cancel = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      over?.classList.remove('drop-over');
      ghost?.remove();
      el.classList.remove('drag-source');
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
  });
}
