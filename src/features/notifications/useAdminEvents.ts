import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { API_BASE_URL } from '../../config/env';

// Subscribes to /api/v1/admin/events SSE stream and invalidates affected React Query caches.
export function useAdminEvents(enabled = true) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    const url = `${API_BASE_URL.replace(/\/$/, '')}/admin/events`;
    const es = new EventSource(url, { withCredentials: true });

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

    es.addEventListener('RESERVATION_CHANGED', onReservation);
    es.addEventListener('PAYMENT_CHANGED', onReservation);
    es.addEventListener('NOTIFICATION_CHANGED', onNotification);
    es.addEventListener('SLOT_CHANGED', onSlot);
    es.addEventListener('USER_APPROVAL_CHANGED', onNotification);

    return () => {
      es.close();
    };
  }, [enabled, qc]);
}
