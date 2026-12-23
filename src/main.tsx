import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { ApiError } from './api/client';
import { App } from './App';
import { ErrorPage } from './components/ui/ErrorPage';
import { installInvalidFeedback } from './components/ui/motion';
import { hasUnsavedChanges } from './components/ui/useUnsavedChangesGuard';
import { broadcastLogout } from './features/auth/logoutSync';
import { captureInstallPrompt } from './features/install/installApp';
import { APP_ENV } from './config/env';
import { installNewBuildReload } from './utils/newBuild';
import './index.css';

// dev/local look exactly like prod otherwise. AppShell puts the alert count in front: `(3) [DEV] …`.
if (APP_ENV === 'dev' || APP_ENV === 'local') document.title = `[DEV] ${document.title}`;

// A 401 after we had a session means it ended (logout elsewhere, expiry, account change): tell every tab.
function onApiError(err: unknown) {
  if (err instanceof ApiError && err.status === 401 && queryClient.getQueryData(['admin', 'me'])) {
    broadcastLogout();
    void queryClient.invalidateQueries({ queryKey: ['admin', 'me'] });
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onApiError }),
  mutationCache: new MutationCache({ onError: onApiError }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      // No retry on 4xx except one 429 retry after Retry-After (capped 30s); one retry for network/5xx.
      retry: (count, err) =>
        count < 1 && (!(err instanceof ApiError) || err.status >= 500 || err.status === 429),
      retryDelay: (count, err) =>
        err instanceof ApiError && err.status === 429
          ? Math.min(Number(err.details?.retryAfterSec ?? err.details?.retryAfter ?? 5) * 1000, 30_000)
          : Math.min(1000 * 2 ** count, 30_000),
    },
    // Never auto-retry writes (duplicate payments / mails), console-spec 5.3 3).
    mutations: { retry: false },
  },
});

// Data router so the drawer can block in-app navigation while an edit is dirty (useBlocker).
const router = createBrowserRouter([{ path: '*', element: <App />, errorElement: <ErrorPage /> }]);

// After a deploy an open tab may request a chunk that no longer exists: reload once to pick up the new build.
// The timestamp guard stops a reload loop if the file is really missing; the error page shows instead.
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('chunk-reload-at') ?? 0);
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem('chunk-reload-at', String(Date.now()));
  e.preventDefault();
  window.location.reload();
});

// Service worker only for Web Push and the app icon badge (no caching): public/sw.js.
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);

// Test-only switch: the e2e suite stores this so timing never makes a check flaky (playwright.config.ts).
if (localStorage.getItem('console-motion') === 'off') document.documentElement.dataset.motion = 'off';
// Liquid Glass lensing needs an SVG filter in backdrop-filter, which only Chromium renders (index.css html.lg-refract).
if (/Chrome\//.test(navigator.userAgent)) document.documentElement.classList.add('lg-refract');
installInvalidFeedback();
captureInstallPrompt();
installNewBuildReload(hasUnsavedChanges);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
