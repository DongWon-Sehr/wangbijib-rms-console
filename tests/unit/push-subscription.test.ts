import { describe, expect, it, vi } from 'vitest';
import { currentSubscription } from '../../src/features/notifications/usePush';

// Base64url of bytes 1..65 and 2..66: two different VAPID public keys.
const b64 = (from: number) => btoa(String.fromCharCode(...Array.from({ length: 65 }, (_, i) => from + i))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const KEY = b64(1);
const OLD = b64(2);

const reg = (subKey: string | null) => {
  const old = subKey ? {
    options: { applicationServerKey: Uint8Array.from(atob(subKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)).buffer },
    unsubscribe: vi.fn().mockResolvedValue(true),
  } : null;
  const fresh = { endpoint: 'new' };
  const pushManager = { getSubscription: vi.fn().mockResolvedValue(old), subscribe: vi.fn().mockResolvedValue(fresh) };
  return { r: { pushManager } as unknown as ServiceWorkerRegistration, old, fresh, pushManager };
};

describe('currentSubscription', () => {
  it('keeps a subscription made with the server key', async () => {
    const { r, old, pushManager } = reg(KEY);
    expect(await currentSubscription(r, KEY)).toBe(old);
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('replaces a subscription made with another key (every push to it is 403)', async () => {
    const { r, old, fresh, pushManager } = reg(OLD);
    expect(await currentSubscription(r, KEY)).toBe(fresh);
    expect(old!.unsubscribe).toHaveBeenCalled();
    expect(new Uint8Array(pushManager.subscribe.mock.calls[0]![0].applicationServerKey)[0]).toBe(1);
  });

  it('returns null when there is no subscription', async () => {
    expect(await currentSubscription(reg(null).r, KEY)).toBeNull();
  });
});
