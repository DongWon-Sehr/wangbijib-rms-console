import { useEffect, useId, useRef } from 'react';
import { useBlocker, useLocation } from 'react-router-dom';
import { confirmDialog } from './ConfirmDialog';

export const UNSAVED_MESSAGE = '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?';

/** Asks before discarding (shared confirm dialog): true when nothing is dirty or the user confirms. */
export async function confirmDiscard(dirty: boolean): Promise<boolean> {
  return !dirty || confirmDialog({
    title: '나가기',
    message: UNSAVED_MESSAGE,
    confirmLabel: '무시하고 나가기',
    cancelLabel: '계속 편집',
    tone: 'danger',
  });
}

// React Router allows one active blocker, and the reservation drawer is mounted on every route, so dirty
// forms register here and a single <UnsavedChangesBlocker /> (App) consults the registry.
const dirtySources = new Set<string>();

/** Any form with unsaved edits open right now. */
export const hasUnsavedChanges = () => dirtySources.size > 0;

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

/**
 * Confirms route changes (menu, back, links) and reload/tab close while anything is dirty. Same-path query changes
 * pass when the app makes them (its own confirmDiscard asks), but browser Back/Forward (POP) between them is guarded.
 */
export function UnsavedChangesBlocker() {
  const location = useLocation();
  const asking = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      dirtySources.size > 0 &&
      (currentLocation.pathname !== nextLocation.pathname ||
        (historyAction === 'POP' && currentLocation.search !== nextLocation.search)),
  );
  // A second POP while asking (Back then Forward) replaces the blocker; answer the latest one, not the first.
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;
  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return;
    asking.current = true;
    void confirmDiscard(true).then((ok) => {
      asking.current = false;
      const b = blockerRef.current;
      if (b.state !== 'blocked') return;
      if (!ok) return b.reset();
      // The leaving pages unmount and unregister; clear now so their unmount navigation isn't re-blocked.
      // A same-path POP keeps the page mounted: it drops its own keys if the query change resets its forms.
      if (b.location.pathname !== pathRef.current) dirtySources.clear();
      b.proceed();
    });
  }, [blocker]);
  // Reload/tab close: the browser's own prompt, which pages cannot restyle.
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
