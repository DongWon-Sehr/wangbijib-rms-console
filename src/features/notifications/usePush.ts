import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { apiJson } from '../settings/api';

// Web Push needs a service worker and PushManager: iOS only has them in the home-screen app (16.4+).
const supported = () =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof PushManager !== 'undefined' && typeof Notification !== 'undefined';

const toKey = (b64url: string) => {
  const raw = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

const save = (sub: PushSubscription) =>
  apiJson<void>('/admin/push/subscription', { method: 'PUT', body: JSON.stringify(sub.toJSON()) });

// Push on this device: hidden (`available` false) when the browser cannot or the server has no VAPID key.
export function usePush() {
  const config = useQuery({
    queryKey: ['admin', 'push', 'config'],
    enabled: supported(),
    staleTime: Infinity,
    queryFn: () => apiJson<{ publicKey: string | null }>('/admin/push/config'),
  });
  const publicKey = config.data?.publicKey ?? null;
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A subscription from an earlier login is saved again: the server binds it to this session.
  useEffect(() => {
    if (!publicKey) return;
    void navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setOn(!!sub && Notification.permission === 'granted');
        if (sub && Notification.permission === 'granted') return save(sub);
      })
      .catch(() => undefined);
  }, [publicKey]);

  // Called from a tap: iOS asks for permission only inside a user gesture.
  const toggle = useCallback(async () => {
    if (!publicKey) return;
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (on && existing) {
        await apiJson<void>('/admin/push/subscription', { method: 'DELETE', body: JSON.stringify({ endpoint: existing.endpoint }) });
        await existing.unsubscribe();
        setOn(false);
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted') {
        setError('알림 권한이 꺼져 있습니다. 기기 설정에서 알림을 허용해 주세요.');
        return;
      }
      const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }));
      await save(sub);
      setOn(true);
    } catch {
      setError('푸시 알림 설정에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }, [publicKey, on]);

  return { available: supported() && !!publicKey, on, busy, error, toggle };
}

// App icon badge = the header alert total (home-screen app / installed PWA; elsewhere a no-op).
export function setAppBadge(count: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  void (count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => undefined);
}
