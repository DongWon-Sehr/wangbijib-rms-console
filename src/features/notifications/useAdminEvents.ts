import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/env';
import { markReservationChanged, type ChangeType } from './rowHighlight';

export type SseStatus = 'connecting' | 'connected' | 'reconnecting' | 'limited';

// The browser retries dropped streams itself (CONNECTING). A CLOSED stream means a non-retryable HTTP error:
// 401 (logged out / account changed) or 429 (more than 5 streams per session). Re-check the session, then retry later.
const CLOSED_RETRY_MS = 60_000;

const EVENT_TYPES = [
  'RESERVATION_CHANGED',
  'PAYMENT_CHANGED',
  'NOTIFICATION_CHANGED',
  'SLOT_CHANGED',
  'USER_APPROVAL_CHANGED',
] as const;

// One SSE stream per browser: the tab holding the Web Lock is the leader, opens the stream and relays
// events/status over BroadcastChannel; other tabs only listen. Closing the leader tab releases the lock
// and the next tab takes over. Without Web Locks/BroadcastChannel every tab opens its own stream.
const LEADER_LOCK = 'wbj-console-sse-leader';
const CHANNEL = 'wbj-console-sse';

type RelayMessage =
  | { kind: 'event'; type: string; data: string }
  | { kind: 'status'; status: SseStatus }
  | { kind: 'hello' };

// Subscribes to /api/v1/admin/events SSE stream and invalidates affected React Query caches.
export function useAdminEvents(enabled: boolean): SseStatus {
  const qc = useQueryClient();
  const [status, setStatus] = useState<SseStatus>('connecting');

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    const url = `${API_BASE_URL.replace(/\/$/, '')}/admin/events`;

    const highlight = (data: string) => {
      try {
        const p = JSON.parse(data) as { reservationId?: string | null; changeType?: ChangeType };
        if (p.reservationId) markReservationChanged(p.reservationId, p.changeType ?? 'UPDATED');
      } catch {
        // keep-alive or malformed frame: refetch still happens
      }
    };
    const onReservation = (data: string) => {
      highlight(data);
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
    const dispatch = (type: string, data: string) => {
      if (type === 'RESERVATION_CHANGED' || type === 'PAYMENT_CHANGED') onReservation(data);
      else if (type === 'SLOT_CHANGED') onSlot();
      else onNotification();
    };
    // 401 makes the session query fail, which sends the user to /login (and broadcasts the logout).
    const recheckSession = () => void qc.invalidateQueries({ queryKey: ['admin', 'me'] });

    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
    const relay = (msg: RelayMessage) => channel?.postMessage(msg);
    let isLeader = false;
    let lastStatus: SseStatus = 'connecting';
    let wasConnected = false;
    const report = (s: SseStatus) => {
      // Events sent while the stream was down are lost: refetch everything when it comes back (not on the first connect).
      if (s === 'connected' && lastStatus !== 'connected' && wasConnected) {
        void qc.invalidateQueries({ queryKey: ['admin'] });
      }
      if (s === 'connected') wasConnected = true;
      lastStatus = s;
      setStatus(s);
      if (isLeader) relay({ kind: 'status', status: s });
    };

    /** Opens the stream; returns its cleanup. */
    const startStream = () => {
      let es: EventSource | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const connect = () => {
        report(lastStatus === 'connected' ? 'reconnecting' : lastStatus);
        es = new EventSource(url, { withCredentials: true });
        es.onopen = () => report('connected');
        es.onerror = () => {
          if (es?.readyState === EventSource.CLOSED) {
            es.close();
            recheckSession();
            report('limited');
            timer = setTimeout(connect, CLOSED_RETRY_MS);
          } else {
            report('reconnecting');
          }
        };
        for (const type of EVENT_TYPES) {
          es.addEventListener(type, (e) => {
            const data = (e as MessageEvent<string>).data;
            dispatch(type, data);
            relay({ kind: 'event', type, data });
          });
        }
      };
      connect();
      return () => {
        clearTimeout(timer);
        es?.close();
      };
    };

    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!channel || !locks) {
      const stop = startStream();
      return () => {
        stop();
        channel?.close();
      };
    }

    channel.onmessage = (m: MessageEvent<RelayMessage>) => {
      const msg = m.data;
      if (isLeader) {
        if (msg.kind === 'hello') relay({ kind: 'status', status: lastStatus });
        return;
      }
      if (msg.kind === 'event') dispatch(msg.type, msg.data);
      else if (msg.kind === 'status') {
        report(msg.status);
        if (msg.status === 'limited') recheckSession();
      }
    };

    let stopStream: (() => void) | undefined;
    let releaseLock: (() => void) | undefined;
    const abort = new AbortController();
    locks
      .request(LEADER_LOCK, { signal: abort.signal }, () => {
        isLeader = true;
        stopStream = startStream();
        // Hold the lock until this tab unmounts the hook (or closes).
        return new Promise<void>((resolve) => {
          releaseLock = resolve;
        });
      })
      .catch(() => {
        // AbortError: unmounted while waiting to become leader.
      });
    relay({ kind: 'hello' });

    return () => {
      abort.abort();
      stopStream?.();
      releaseLock?.();
      channel.close();
    };
  }, [enabled, qc]);

  return status;
}
