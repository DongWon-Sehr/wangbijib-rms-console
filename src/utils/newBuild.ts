// Installed home-screen apps (iOS, Android) resume without reloading, so after a deploy they keep running the old
// bundle until the app is killed. On every return to the app, index.html is checked and a newer build is loaded.

/** True when the served index.html no longer references the bundle this page is running (a deploy happened). */
export async function isNewBuildServed(): Promise<boolean> {
  const src = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  if (!src) return false;
  const html = await fetch('/', { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : ''))
    .catch(() => '');
  // Only a real build page counts (offline/error pages have no bundle link).
  return html.includes('/assets/') && !html.includes(new URL(src).pathname);
}

/** Reloads into the new build when the app comes back to the foreground, unless `busy()` (unsaved edits). */
export function installNewBuildReload(busy: () => boolean) {
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && !busy() && (await isNewBuildServed())) window.location.reload();
  });
}
