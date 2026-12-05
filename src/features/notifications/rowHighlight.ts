import { useSyncExternalStore } from 'react';

// Recently changed reservations (from SSE RESERVATION_CHANGED / PAYMENT_CHANGED) flash in the list,
// mobile cards and calendar chips for a few seconds (console-spec 5.3 5항).
export type ChangeType = 'CREATED' | 'UPDATED' | 'CANCELLED';

const HIGHLIGHT_MS = 3_000;
let snapshot: Readonly<Record<string, ChangeType>> = {};
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function set(next: Record<string, ChangeType>) {
  snapshot = next;
  for (const l of listeners) l();
}

export function markReservationChanged(id: string, changeType: ChangeType = 'UPDATED') {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      const { [id]: _removed, ...rest } = snapshot;
      set(rest);
    }, HIGHLIGHT_MS),
  );
  set({ ...snapshot, [id]: changeType });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reservation id → change type for currently highlighted reservations. */
export function useRowHighlights(): Readonly<Record<string, ChangeType>> {
  return useSyncExternalStore(subscribe, () => snapshot);
}

/** Classes (see index.css) plus a data attribute for tests/styling. */
export function highlightProps(changeType: ChangeType | undefined) {
  return changeType
    ? { className: `row-flash row-flash-${changeType.toLowerCase()}`, 'data-highlight': changeType }
    : { className: '', 'data-highlight': undefined };
}
