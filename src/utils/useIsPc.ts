import { useSyncExternalStore } from 'react';

/** Tailwind's `md`: below it the console shows its phone layout. */
const PC = '(min-width: 768px)';

/** True from the `md` width up; follows the window while it is resized. For screens that must not load on phones, CSS hides the rest. */
export const useIsPc = () =>
  useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(PC);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia(PC).matches,
  );
