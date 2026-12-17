import { useEffect, useRef } from 'react';

// One document keydown handler for every open overlay: ESC closes only the topmost layer
// (legacy javascript.html order: alert/confirm → sub-modal/dropdown → base modal).
// The shared ConfirmDialog (confirm/alert replacement) registers here too, so it is always the topmost layer.
interface Layer {
  onEscape: () => void;
  trap: boolean;
  el: () => HTMLElement | null;
}

const stack: Layer[] = [];
let scrollLocks = 0;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
}

function onKeyDown(e: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    top.onEscape();
    return;
  }
  const root = top.el();
  if (e.key !== 'Tab' || !top.trap || !root) return;
  const items = focusables(root);
  if (items.length === 0) {
    e.preventDefault();
    root.focus();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement as HTMLElement | null;
  if (e.shiftKey && (active === first || !root.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !root.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Registers an overlay while `open`. Dialogs (`trap: true`, default) also get initial focus,
 * a Tab focus trap, and focus restore on close; dropdowns pass `trap: false` for ESC only.
 * `lockScroll` (default: same as `trap`) stops the page behind from scrolling while open.
 * `onEscape` decides what ESC does (e.g. ignore while a request is in flight, ask before
 * discarding a dirty form).
 */
export function useDialogLayer<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onEscape: () => void,
  { trap = true, lockScroll = trap }: { trap?: boolean; lockScroll?: boolean } = {},
) {
  const ref = useRef<T>(null);
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  useEffect(() => {
    if (!open) return;
    const layer: Layer = { onEscape: () => escapeRef.current(), trap, el: () => ref.current };
    stack.push(layer);
    if (stack.length === 1) document.addEventListener('keydown', onKeyDown);
    if (lockScroll && scrollLocks++ === 0) document.documentElement.style.overflow = 'hidden';

    const previous = trap ? (document.activeElement as HTMLElement | null) : null;
    const root = ref.current;
    if (trap && root && !root.contains(document.activeElement)) {
      (focusables(root)[0] ?? root).focus();
    }

    return () => {
      stack.splice(stack.indexOf(layer), 1);
      if (stack.length === 0) document.removeEventListener('keydown', onKeyDown);
      if (lockScroll && --scrollLocks === 0) document.documentElement.style.overflow = '';
      if (previous?.isConnected) previous.focus();
    };
  }, [open, trap, lockScroll]);

  return ref;
}
