import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/env';

export type SseStatus = 'connecting' | 'connected' | 'reconnecting' | 'limited';

// The browser retries dropped streams itself (CONNECTING). A CLOSED stream means a non-retryable HTTP error:
// 401 (logged out / account changed) or 429 (more than 5 streams per session). Re-check the session, then retry later.
const CLOSED_RETRY_MS = 60_000;

// Subscribes to /api/v1/admin/events SSE stream and invalidates affected React Query caches.
export function useAdminEvents(enabled: boolean): SseStatus {
  const qc = useQueryClient();
  const [status, setStatus] = useState<SseStatus>('connecting');

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    const url = `${API_BASE_URL.replace(/\/$/, '')}/admin/events`;
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const onReservation = () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      // Open drawer detail (PAYMENT_CHANGED settles RETRYING deposits) and slot remaining seats.
      void qc.invalidateQueries({ queryKey: ['admin', 'reservation'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'slots'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    };
    const onNotification = () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    };
    const onSlot = () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'slots'] });
    };

    const connect = () => {
      setStatus((s) => (s === 'connected' ? 'reconnecting' : s));
      es = new EventSource(url, { withCredentials: true });
      es.onopen = () => setStatus('connected');
      es.onerror = () => {
        if (es?.readyState === EventSource.CLOSED) {
          es.close();
          // 401 makes the session query fail, which sends the user to /login (and broadcasts the logout).
          void qc.invalidateQueries({ queryKey: ['admin', 'me'] });
          setStatus('limited');
          timer = setTimeout(connect, CLOSED_RETRY_MS);
        } else {
          setStatus('reconnecting');
        }
      };
      es.addEventListener('RESERVATION_CHANGED', onReservation);
      es.addEventListener('PAYMENT_CHANGED', onReservation);
      es.addEventListener('NOTIFICATION_CHANGED', onNotification);
      es.addEventListener('SLOT_CHANGED', onSlot);
      es.addEventListener('USER_APPROVAL_CHANGED', onNotification);
    };
    connect();

    return () => {
      clearTimeout(timer);
      es?.close();
    };
  }, [enabled, qc]);

  return status;
}
