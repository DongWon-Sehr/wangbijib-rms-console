// Shared motion helpers; the animations themselves are CSS classes in index.css (console-spec 3.1 "모션").
// Motion plays on every device, whatever the OS reduce-motion setting (owner's decision). Only the e2e suite
// turns it off, via <html data-motion="off"> (main.tsx): then nothing moves and nothing waits.

// No matchMedia (jsdom in unit tests) counts as off: nothing to animate there.
export const motionOff = () => !window.matchMedia || document.documentElement.dataset.motion === 'off';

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
    if (motionOff()) return;
    const ghost = el.cloneNode(true) as HTMLElement;
    // cloneNode copies attributes, not what was typed or ticked.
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
