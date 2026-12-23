import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationLogTimeline } from '../../src/features/reservations/NotificationLogTimeline';
import { apiJson } from '../../src/features/settings/api';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Regressions found by the real-stack QA suite (tests/e2e-live).
describe('settings apiJson', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends no JSON content-type on bodiless requests (Fastify 400s an empty JSON body)', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    await apiJson('/admin/holidays/2027-02-23', { method: 'DELETE' });
    await apiJson('/admin/mail-templates', { method: 'POST', body: '{}' });
    const headers = (fetchMock.mock.calls as unknown as Array<[string, RequestInit]>).map(([, init]) => init.headers as Record<string, string>);
    expect(headers[0]).not.toHaveProperty('content-type');
    expect(headers[1]).toMatchObject({ 'content-type': 'application/json' });
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].credentials).toBe('include');
  });
});

describe('NotificationLogTimeline', () => {
  it('shows send times in KST, not the raw UTC ISO string', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    // Seeded template lists (staleTime Infinity → no fetch): names come from the lists, not the log.
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    qc.setQueryData(['admin', 'ops', 'templates'], []);
    qc.setQueryData(['admin', 'ops', 'system-templates'], [{ id: 's1', code: 'BOOKING_CONFIRMED', name: '예약 확정 안내' }]);
    const log = { id: 'l1', systemTemplateCode: 'BOOKING_CONFIRMED', recipientEmail: 'a@example.com', status: 'SENT', createdAt: '2026-12-05T08:22:00.000Z' };
    const deleted = { id: 'l2', templateId: 'gone', status: 'SENT', createdAt: '2026-12-04T08:22:00.000Z' };
    act(() => root.render(<QueryClientProvider client={qc}><NotificationLogTimeline emailLogs={[log, deleted]} telegramLogs={[]} /></QueryClientProvider>));
    expect(el.textContent).toContain('2026-12-05 17:22');
    expect(el.textContent).not.toContain('08:22');
    expect(el.textContent).toContain('[메일] 예약 확정 안내');
    expect(el.textContent).not.toContain('BOOKING_CONFIRMED');
    expect(el.textContent).toContain('[메일] 수동 메일');
    act(() => root.unmount());
  });
});
