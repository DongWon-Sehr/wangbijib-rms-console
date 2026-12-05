import { useEffect, useId } from 'react';
import { useBlocker } from 'react-router-dom';

export const UNSAVED_MESSAGE = '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?';

/** Asks before discarding: true when nothing is dirty or the user confirms. */
export function confirmDiscard(dirty: boolean): boolean {
  return !dirty || window.confirm(UNSAVED_MESSAGE);
}

// React Router allows one active blocker, and the reservation drawer is mounted on every route, so dirty
// forms register here and a single <UnsavedChangesBlocker /> (App) consults the registry.
const dirtySources = new Set<string>();

/** Registers `dirty` for route-change/reload confirmation; returns `release()` to drop it right before an intended leave. */
export function useUnsavedChangesGuard(dirty: boolean): () => void {
  const key = useId();
  useEffect(() => {
    if (!dirty) return;
    dirtySources.add(key);
    return () => {
      dirtySources.delete(key);
    };
  }, [dirty, key]);
  return () => dirtySources.delete(key);
}

/** Confirms route changes (menu, back, links; same-path query changes pass) and reload/tab close while anything is dirty. */
export function UnsavedChangesBlocker() {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirtySources.size > 0 && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(UNSAVED_MESSAGE)) {
      // The leaving pages unmount and unregister; clear now so their unmount navigation isn't re-blocked.
      dirtySources.clear();
      blocker.proceed();
    } else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtySources.size === 0) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);
  return null;
}
