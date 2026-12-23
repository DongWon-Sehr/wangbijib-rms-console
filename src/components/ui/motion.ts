// Shared motion helpers; the animations themselves are CSS classes in index.css (console-spec 3.1 "모션").
// Motion plays on every device, whatever the OS reduce-motion setting (owner's decision). Only the e2e suite
// turns it off, via <html data-motion="off"> (main.tsx): then nothing moves and nothing waits.

// No matchMedia (jsdom in unit tests) counts as off: nothing to animate there.
export const motionOff = () => !window.matchMedia || document.documentElement.dataset.motion === 'off';

/** Web Animations timing for an Apple spring token of index.css (`--spring-<name>` + `--spring-<name>-ms`). */
export function spring(name: 'press' | 'snappy' | 'smooth' | 'sheet'): KeyframeAnimationOptions {
  const css = getComputedStyle(document.documentElement);
  // The CSS minifier may rewrite `642ms` as `.642s`.
  const raw = css.getPropertyValue(`--spring-${name}-ms`).trim();
  const ms = raw.endsWith('ms') ? parseFloat(raw) : parseFloat(raw) * 1000;
  return {
    duration: ms || 300,
    easing: css.getPropertyValue(`--spring-${name}`).trim() || 'ease-out',
  };
}

/** Time `count` staggered `.motion-row.is-leaving` rows need to slide out and collapse (index.css); 0 when motion is off. */
export const leaveMs = (count = 1) => (motionOff() ? 0 : 220 + 160 + (count - 1) * 50);

/**
 * Ref callback for an overlay root (dimmer or popover). When React removes it, an inert copy plays
 * `.motion-exit` and removes itself, so dialogs and menus close smoothly without delaying their unmount.
 * Pass the function itself (`ref={exitMotion}`), never a new arrow, or every render would count as a close.
 */
export function exitMotion(el: HTMLElement | null) {
  if (!el) return;
  return () => {
    // data-instant-exit: the caller replaces this overlay with another one at once (e.g. switching header popovers).
    if (motionOff() || el.hasAttribute('data-instant-exit')) return;
    const ghost = el.cloneNode(true) as HTMLElement;
    // cloneNode copies attributes, not what was typed or ticked.
    // An absolutely placed panel would land elsewhere under <body>: pin the copy where the original is now.
    const box = getComputedStyle(el).position === 'fixed' ? null : el.getBoundingClientRect();
    // A menu inside a dialog stacks in the dialog's layer; under <body> its copy needs that layer's z-index to stay on top.
    let z = 0;
    for (let n: HTMLElement | null = el; n; n = n.parentElement) z = Math.max(z, Number(getComputedStyle(n).zIndex) || 0);
    const from = el.querySelectorAll<HTMLInputElement>('input, textarea, select');
    ghost.querySelectorAll<HTMLInputElement>('input, textarea, select').forEach((g, i) => {
      g.value = from[i]!.value;
      g.checked = from[i]!.checked;
    });
    // React detaches refs before it removes the node; StrictMode's re-attach keeps it in the page, a real close does not.
    queueMicrotask(() => {
      if (el.isConnected) return;
      for (const n of [ghost, ...ghost.querySelectorAll('[id], [data-testid]')]) {
        n.removeAttribute('id');
        n.removeAttribute('data-testid');
      }
      if (box) {
        Object.assign(ghost.style, {
          position: 'fixed',
          inset: 'auto',
          top: `${box.top}px`,
          left: `${box.left}px`,
          width: `${box.width}px`,
          minWidth: `${box.width}px`, // a min-width in % would now resolve against the viewport
          margin: '0',
        });
      }
      if (z) ghost.style.zIndex = String(z);
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.classList.add('motion-exit');
      document.body.append(ghost);
      ghost.addEventListener('animationend', (e) => e.target === ghost && ghost.remove());
      setTimeout(() => ghost.remove(), 600); // in case animationend never fires
    });
  };
}

/**
 * Ref callback for a menu or popover opened from a button (`.motion-menu`): it grows out of the trigger (scale from the
 * trigger's centre + fade) and, through exitMotion, shrinks back into it on close. The trigger is the element with
 * `aria-expanded="true"` next to the panel. Measured in the next frame (still before the first paint) so callers that
 * place the panel in a layout effect are already placed. Stable function: pass it as is, like exitMotion.
 */
export function menuMotion(el: HTMLElement | null) {
  if (!el) return;
  requestAnimationFrame(() => {
    if (!el.isConnected) return;
    const trigger = [...(el.parentElement?.querySelectorAll('[aria-expanded="true"]') ?? [])].find((t) => !el.contains(t));
    const p = el.getBoundingClientRect();
    const t = trigger?.getBoundingClientRect();
    // The copy exitMotion leaves keeps this inline origin, so the close shrinks toward the same point.
    el.style.transformOrigin = t ? `${t.left + t.width / 2 - p.left}px ${t.top + t.height / 2 - p.top}px` : 'top center';
    if (motionOff()) return;
    el.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], spring('snappy'));
  });
  return exitMotion(el);
}

/**
 * A save that validation blocked: marks `fields` invalid (red border until edited) and shakes the
 * nearest form or dialog panel around `from`. The error text itself stays the caller's.
 */
export function rejectSave(from: Element | null | undefined, fields: Array<Element | null | undefined> = []) {
  for (const f of fields) f?.setAttribute('data-invalid', '');
  const box = from?.closest('form, .motion-pop, .motion-drawer') ?? from;
  if (!(box instanceof HTMLElement) || motionOff()) return;
  // Web Animations on `translate`, so the panel's own CSS animation (pop-in) is not replayed afterwards.
  box.classList.add('motion-shake');
  const x = (px: number) => ({ translate: `${px}px 0` });
  box
    .animate([x(0), x(-6), x(6), x(-6), x(6), x(-2), x(0)], { duration: 400, easing: 'ease-out' })
    .finished.catch(() => undefined)
    .finally(() => box.classList.remove('motion-shake'));
}

/** Every native constraint check (required, min, max, pattern) that stops a submit shakes its form; editing clears the mark. */
export function installInvalidFeedback() {
  document.addEventListener('invalid', (e) => rejectSave(e.target as Element, [e.target as Element]), true);
  document.addEventListener(
    'input',
    (e) => {
      const t = e.target as HTMLInputElement;
      const marked = t.closest?.('[data-invalid]');
      if (marked && (marked !== t || t.validity?.valid !== false)) marked.removeAttribute('data-invalid');
    },
    true,
  );
}
