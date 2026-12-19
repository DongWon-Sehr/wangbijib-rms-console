import { useEffect, useMemo, useState } from 'react';
import { matchPath, useLocation, useNavigate, type Location } from 'react-router-dom';
import { ApiError, formatApiError } from '../../api/client';
import { useAdminReservationDetail, useBranches, type AdminMe } from '../../api/queries';
import { useCan } from '../auth/useCan';
import { ReservationDrawer } from './ReservationDrawer';
import { exitMotion } from '../../components/ui/motion';

/** Drawer bound to `/reservations/:id` (Telegram, bell, activity feed, list, calendar). */
export function ReservationRouteDrawer({ me }: { me: AdminMe }) {
  const location = useLocation();
  const navigate = useNavigate();
  const can = useCan(me);
  const branchesQuery = useBranches();
  const [toast, setToast] = useState<string | null>(null);

  const id = matchPath('/reservations/:id', location.pathname)?.params.id ?? null;
  const background = (location.state as { background?: Location } | null)?.background;
  const detailQuery = useAdminReservationDetail(id);

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );

  function close(message?: string) {
    if (message) setToast(message);
    // List filters live in the query string; carry it back when the drawer was opened from the list.
    navigate(background ?? { pathname: '/reservations', search: location.search });
  }

  // Unknown / forbidden id from a deep link: toast and fall back to the list.
  useEffect(() => {
    const err = detailQuery.error;
    if (!id || !(err instanceof ApiError) || err.status >= 500) return;
    setToast(formatApiError(err));
    navigate('/reservations', { replace: true });
  }, [detailQuery.error, id, navigate]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <>
      <ReservationDrawer
        reservationId={id}
        me={me}
        branches={permittedBranches}
        onClose={close}
        onSelectReservation={(next) =>
          navigate({ pathname: `/reservations/${next}`, search: location.search }, { state: location.state })
        }
      />
      {toast && (
        <div
          role="status"
          data-testid="toast"
          ref={exitMotion}
          className="motion-toast fixed bottom-4 left-1/2 z-[60] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </>
  );
}
