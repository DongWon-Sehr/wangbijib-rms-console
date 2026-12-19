// Web Push + app icon badge only (no fetch handler, no caching). Payload from the API: { title, body, url, count }.
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const count = Number(data.count) || 0;
  const badge = count > 0 ? self.navigator.setAppBadge?.(count) : self.navigator.clearAppBadge?.();
  event.waitUntil(
    Promise.all([
      Promise.resolve(badge).catch(() => undefined),
      self.registration.showNotification(data.title || '왕비집 알림', {
        body: data.body || '',
        icon: '/icon-192.png',
        data: { url: data.url || '/' },
      }),
    ]),
  );
});

// Take open pages at once so a notification tap can navigate them.
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Tap: focus an open console window and go to the alert's page, else open one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (!win) return self.clients.openWindow(url);
      return win
        .focus()
        .then((w) => (w || win).navigate(url))
        .catch(() => self.clients.openWindow(url));
    }),
  );
});
