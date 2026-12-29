import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiClient, isLoggedOutError, unwrap } from './client';
import { apiJson } from '../features/settings/api';
import type { paths } from './schema';

export type AdminMe =
  paths['/api/v1/admin/auth/me']['get']['responses']['200']['content']['application/json']['data'];
export type PublicBranch =
  paths['/api/v1/public/branches']['get']['responses']['200']['content']['application/json']['data'][number];
// transferRequestedAt: "변경 문의중" marker (API 1.7.0); optional until the openapi spec carries it (then `pnpm api:gen`).
// transferRequestedBranchNameKo: the branch that mail offered; null or absent = unknown.
type TransferRequestMarker = { transferRequestedAt?: string | null; transferRequestedBranchNameKo?: string | null };
export type AdminReservationSummary =
  paths['/api/v1/admin/reservations']['get']['responses']['200']['content']['application/json']['data'][number] &
    TransferRequestMarker;
export type AdminReservationDetail =
  paths['/api/v1/admin/reservations/{id}']['get']['responses']['200']['content']['application/json']['data'] &
    TransferRequestMarker;
export type AdminCalendarData =
  paths['/api/v1/admin/calendar']['get']['responses']['200']['content']['application/json']['data'];

export type ListReservationsQuery = NonNullable<
  paths['/api/v1/admin/reservations']['get']['parameters']['query']
> & { transferRequested?: 'true' | 'false' };
export type BookingPolicy =
  paths['/api/v1/public/booking-policy']['get']['responses'][200]['content']['application/json']['data'];
export type CalendarQuery = NonNullable<
  paths['/api/v1/admin/calendar']['get']['parameters']['query']
>;

export const queryKeys = {
  me: ['admin', 'me'] as const,
  branches: ['public', 'branches'] as const,
  bookingPolicy: ['public', 'booking-policy'] as const,
  reservations: (q: ListReservationsQuery) => ['admin', 'reservations', q] as const,
  reservation: (id: string) => ['admin', 'reservation', id] as const,
  calendar: (q: CalendarQuery) => ['admin', 'calendar', q] as const,
};

export function useAdminMe() {
  return useQuery({
    queryKey: queryKeys.me,
    // A 401/403 is final; 429, 5xx or a dropped connection (API restart) retry twice with backoff before the error page.
    retry: (count, err) => count < 2 && !isLoggedOutError(err),
    retryDelay: (count, err) =>
      err instanceof ApiError && err.status === 429 && Number(err.details?.retryAfterSec) > 0
        ? Math.min(Number(err.details?.retryAfterSec) * 1000, 30_000)
        : 1000 * 2 ** count,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/auth/me');
      return unwrap(res).data;
    },
  });
}

export async function startOAuth(provider: 'google' | 'kakao', redirectUri: string) {
  const res = await apiClient.GET('/api/v1/admin/auth/oauth/{provider}/start', {
    params: { path: { provider }, query: { redirectUri } },
  });
  return unwrap(res).data;
}

export async function completeOAuth(
  provider: 'google' | 'kakao',
  body: { code: string; redirectUri: string; state: string },
) {
  const res =
    provider === 'google'
      ? await apiClient.POST('/api/v1/admin/auth/google', { body })
      : await apiClient.POST('/api/v1/admin/auth/kakao', { body });
  return unwrap(res).data;
}

export function useUpdateMyName() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await apiClient.PATCH('/api/v1/admin/auth/me', { body: { name } });
      return unwrap(res).data;
    },
    onSuccess: (me) => qc.setQueryData(queryKeys.me, me),
  });
}

// Test mode (real super admin only): the session is authorized as `role`. A full reload afterwards resets every
// cached query and the SSE stream, which the API scoped to the role at connect time.
export function useTestMode() {
  return useMutation({
    mutationFn: async (next: { role: 'VIEWER' | 'MANAGER' | 'ADMIN' | 'SUPER_ADMIN'; branchIds: string[] } | null) => {
      const res = next
        ? await apiClient.PUT('/api/v1/admin/auth/test-mode', { body: next })
        : await apiClient.DELETE('/api/v1/admin/auth/test-mode');
      return unwrap(res).data;
    },
    onSuccess: () => window.location.reload(),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.POST('/api/v1/admin/auth/logout');
      return unwrap(res).data;
    },
    onSuccess: () => {
      qc.clear();
    },
  });
}

export function useBranches() {
  return useQuery({
    queryKey: queryKeys.branches,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/public/branches');
      return unwrap(res).data;
    },
  });
}

/** Shared booking rules (cutoffs, deposit tiers); the settings form saves and invalidates this key. */
export function useBookingPolicy() {
  return useQuery({
    queryKey: queryKeys.bookingPolicy,
    queryFn: async () => unwrap(await apiClient.GET('/api/v1/public/booking-policy')).data,
  });
}

export function useAdminReservations(query: ListReservationsQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.reservations(query),
    enabled,
    // A filter/page change keeps the current rows (dimmed, data-stale) until the new ones land: no spinner, no jump.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/reservations', {
        params: { query },
      });
      const body = unwrap(res);
      return { ...body, data: body.data as AdminReservationSummary[] };
    },
  });
}

export type DuplicateGroup =
  paths['/api/v1/admin/reservations/duplicate-groups']['get']['responses']['200']['content']['application/json']['data'][number];

/** Upcoming duplicate suspects grouped by shared email/phone (key under 'reservations' so mutations refresh it). */
export function useDuplicateGroups(branchIds: string, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'reservations', 'duplicate-groups', branchIds],
    enabled,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/reservations/duplicate-groups', {
        params: { query: branchIds ? { branchIds } : {} },
      });
      return unwrap(res).data;
    },
  });
}

export function useAdminReservationDetail(id: string | null) {
  return useQuery({
    queryKey: queryKeys.reservation(id ?? ''),
    enabled: Boolean(id),
    // 4xx (bad/unknown/forbidden id from a deep link) won't change on retry.
    retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 1,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/reservations/{id}', {
        params: { path: { id: id! } },
      });
      return unwrap(res).data as AdminReservationDetail;
    },
  });
}

export function useAdminCalendar(query: CalendarQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.calendar(query),
    enabled,
    // Previous period stays (dimmed) while the next loads — same view only: month and week rows differ in shape.
    placeholderData: (prev, prevQuery) => ((prevQuery?.queryKey[2] as CalendarQuery | undefined)?.view === query.view ? prev : undefined),
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/calendar', {
        params: { query },
      });
      return unwrap(res).data;
    },
  });
}

export function useMarkReservationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/read', {
        params: { path: { id } },
      });
      return unwrap(res).data;
    },
    onSuccess: (_data, id) => {
      // Cancel first: on a fresh load (Telegram deep link) the first list/feed load can still be in flight, sent
      // before this read, and an invalidate would only join it (React Query does not restart a fetch with no data yet).
      const refetch = (queryKey: readonly unknown[]) =>
        void qc.cancelQueries({ queryKey }).then(() => qc.invalidateQueries({ queryKey }));
      refetch(['admin', 'reservations']);
      // Patch, not refetch: the drawer reads again after each change, and a refetch would drop the one-off
      // `depositProcessing` the status/deposit response just put in the cache.
      qc.setQueryData(queryKeys.reservation(id), (old: { isRead: boolean } | undefined) => old && { ...old, isRead: true });
      // The header 예약 알림 read state and badge follow reservation reads.
      refetch(['admin', 'notifications', 'activity']);
    },
  });
}

// Per-admin: marks every unread reservation in the given branches (all permitted when omitted) as read.
export function useMarkAllReservationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (branchIds?: string) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/read-all', {
        params: { query: branchIds ? { branchIds } : {} },
      });
      return unwrap(res).data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservation'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications', 'activity'] });
    },
  });
}

export function useCreateAdminReservation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      idempotencyKey: string;
      body: paths['/api/v1/admin/reservations']['post']['requestBody']['content']['application/json'];
    }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations', {
        headers: { 'Idempotency-Key': params.idempotencyKey },
        body: params.body,
      });
      return unwrap(res).data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
    },
  });
}

export function useUpdateAdminReservation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      id: string;
      body: paths['/api/v1/admin/reservations/{id}']['patch']['requestBody']['content']['application/json'];
    }) => {
      const res = await apiClient.PATCH('/api/v1/admin/reservations/{id}', {
        params: { path: { id: params.id } },
        body: params.body,
      });
      return unwrap(res).data;
    },
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.reservation(data.id), data);
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
    },
  });
}

export function useChangeReservationStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      id: string;
      body: paths['/api/v1/admin/reservations/{id}/status']['patch']['requestBody']['content']['application/json'];
    }) => {
      const res = await apiClient.PATCH('/api/v1/admin/reservations/{id}/status', {
        params: { path: { id: params.id } },
        body: params.body,
      });
      return unwrap(res).data;
    },
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.reservation(data.id), data);
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
    },
  });
}

export function useTransferReservation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      id: string;
      idempotencyKey: string;
      body: paths['/api/v1/admin/reservations/{id}/transfer']['post']['requestBody']['content']['application/json'];
    }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/transfer', {
        params: { path: { id: params.id } },
        headers: { 'Idempotency-Key': params.idempotencyKey },
        body: params.body,
      });
      return unwrap(res).data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
    },
  });
}

// Clears the "변경 문의중" marker by hand (guest declined the move and stays). 204 or the row: both refetch.
export function useClearTransferRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiJson<unknown>(`/admin/reservations/${id}/transfer-request`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(id) });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
    },
  });
}

export function useNotificationCounts(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'notifications', 'counts'],
    enabled,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/notifications/counts');
      return unwrap(res).data;
    },
  });
}

export function useNotificationItems(
  category?: 'bouncedEmails' | 'failedTelegram' | 'unpaidDeposits' | 'pendingApprovalUsers',
  enabled = true,
) {
  return useQuery({
    queryKey: ['admin', 'notifications', 'items', category ?? 'all'],
    enabled,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/notifications/items', {
        params: { query: { ...(category ? { category } : {}), limit: 20 } },
      });
      return unwrap(res).data.items;
    },
  });
}

export function useActivityFeed(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'notifications', 'activity'],
    enabled,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/notifications/activity', {
        params: { query: { limit: 20 } },
      });
      return unwrap(res).data;
    },
  });
}

// Hides header notifications for the current admin only (the API keeps the data; other admins still see them).
export function useDismissNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { feed: 'items' | 'activity'; id: string }) => {
      const res =
        p.feed === 'items'
          ? await apiClient.DELETE('/api/v1/admin/notifications/items/{id}', { params: { path: { id: p.id } } })
          : await apiClient.DELETE('/api/v1/admin/notifications/activity/{id}', { params: { path: { id: p.id } } });
      if (!res.response.ok) throw new Error('알림을 지우지 못했습니다.');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  });
}

export function useClearNotifications() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (feed: 'items' | 'activity') => {
      const res =
        feed === 'items'
          ? await apiClient.POST('/api/v1/admin/notifications/items/clear')
          : await apiClient.POST('/api/v1/admin/notifications/activity/clear');
      if (!res.response.ok) throw new Error('알림을 비우지 못했습니다.');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  });
}

export function useCorrectEmailAndResend() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { id: string; newEmail: string }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/email/correct-and-resend', {
        params: { path: { id: params.id } },
        body: { newEmail: params.newEmail },
      });
      return unwrap(res).data;
    },
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(vars.id) });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
  });
}

export function useSendTemplateEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      id: string;
      body: paths['/api/v1/admin/reservations/{id}/email/send-template']['post']['requestBody']['content']['application/json'];
    }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/email/send-template', {
        params: { path: { id: params.id } },
        body: params.body,
      });
      return unwrap(res).data;
    },
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(vars.id) });
    },
  });
}

// Deposit mutations share a key so the drawer can ignore ESC while any of them is in flight.
export const DEPOSIT_MUTATION_KEY = ['admin', 'deposit'] as const;

export function useVoidDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: DEPOSIT_MUTATION_KEY,
    mutationFn: async (params: { id: string; idempotencyKey: string; reason?: string }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/deposit/void', {
        params: { path: { id: params.id } },
        headers: { 'Idempotency-Key': params.idempotencyKey },
        body: params.reason ? { reason: params.reason } : {},
      });
      return unwrap(res).data;
    },
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(vars.id) });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
    },
  });
}

export function useRefundDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: DEPOSIT_MUTATION_KEY,
    mutationFn: async (params: { id: string; idempotencyKey: string; refundRate: 50 | 100; reason: string }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/deposit/refund', {
        params: { path: { id: params.id } },
        headers: { 'Idempotency-Key': params.idempotencyKey },
        body: { refundRate: params.refundRate, reason: params.reason },
      });
      return unwrap(res).data;
    },
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(vars.id) });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
    },
  });
}

// No-show 100% capture again, after the capture from 노쇼 확정 died (NO_SHOW + still AUTHORIZED).
export function useCaptureDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: DEPOSIT_MUTATION_KEY,
    mutationFn: async (params: { id: string; idempotencyKey: string; reason?: string }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/deposit/capture', {
        params: { path: { id: params.id } },
        headers: { 'Idempotency-Key': params.idempotencyKey },
        body: params.reason ? { reason: params.reason } : {},
      });
      return unwrap(res).data;
    },
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(vars.id) });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
    },
  });
}

// shortcut: 전환기 전용, 레거시 환불 완료 후 삭제. Marks a Squarespace deposit REFUNDED after a manual refund (no PG call).
export function useMarkLegacyRefunded() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: DEPOSIT_MUTATION_KEY,
    mutationFn: async (params: { id: string; idempotencyKey: string }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/deposit/legacy-refunded', {
        params: { path: { id: params.id } },
        headers: { 'Idempotency-Key': params.idempotencyKey },
        body: {},
      });
      return unwrap(res).data;
    },
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(vars.id) });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
    },
  });
}

// shortcut: 전환기 전용, 레거시 환불 완료 후 삭제. Imported DEPOSIT_PENDING paid on the old Squarespace link -> legacy CAPTURED (환불 필요).
export function useMarkLegacyPaid() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: DEPOSIT_MUTATION_KEY,
    mutationFn: async (params: { id: string; amountUsd: number; idempotencyKey: string }) => {
      const res = await apiClient.POST('/api/v1/admin/reservations/{id}/deposit/legacy-paid', {
        params: { path: { id: params.id } },
        headers: { 'Idempotency-Key': params.idempotencyKey },
        body: { amountUsd: params.amountUsd },
      });
      return unwrap(res).data;
    },
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(vars.id) });
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
  });
}

// Hard delete (ADMIN): the row leaves lists, calendar, slots and analytics; the open detail is dropped, not refetched.
export function useDeleteReservation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.DELETE('/api/v1/admin/reservations/{id}', { params: { path: { id } } });
      if (!res.response.ok) unwrap(res);
    },
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: queryKeys.reservation(id) });
      for (const key of ['reservations', 'calendar', 'slots', 'analytics', 'notifications']) {
        void qc.invalidateQueries({ queryKey: ['admin', key] });
      }
    },
  });
}

export interface EffectiveSlot {
  slotTime: string;
  effectiveCapacity: number;
  bookedTeams: number;
  source: 'OVERRIDE' | 'DEFAULT' | 'OPERATING_HOURS';
  reason?: string | null;
}

export interface EffectiveBranchDay {
  branchId: string;
  date: string;
  slots: EffectiveSlot[];
}

export interface Holiday {
  holidayDate: string;
  name: string;
  source: string;
  isActive: boolean;
  adminOverride: boolean;
}

/** `GET /admin/holidays?year=` (every role). Same key as 설정 → 공휴일 관리, so its edits refresh the calendar. */
export function useHolidays(year: number) {
  return useQuery({
    queryKey: ['admin', 'ops', 'holidays', year],
    staleTime: 60 * 60_000,
    queryFn: () => apiJson<Holiday[]>(`/admin/holidays?year=${year}`),
  });
}

/** `GET /admin/slots/effective` (max 42 days, permitted branches only). */
export function fetchEffectiveSlots(branchIds: string[], dateFrom: string, dateTo: string) {
  const qs = new URLSearchParams({ branchIds: branchIds.join(','), dateFrom, dateTo });
  return apiJson<EffectiveBranchDay[]>(`/admin/slots/effective?${qs}`);
}

/** Effective slots of several branches on one date, or `date`..`dateTo` (calendar day and week views). */
export function useEffectiveSlotsByBranch(branchIds: string[], date: string, enabled = true, dateTo = date) {
  return useQuery({
    queryKey: ['admin', 'slots', 'effective', branchIds.join(','), date, dateTo],
    enabled: enabled && branchIds.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date),
    queryFn: () => fetchEffectiveSlots(branchIds, date, dateTo),
  });
}

/** Effective capacity + booked teams for one branch/date (`GET /admin/slots/effective`, untyped in openapi). */
export function useEffectiveSlots(branchId: string, date: string) {
  return useQuery({
    queryKey: ['admin', 'slots', 'effective', branchId, date],
    enabled: Boolean(branchId) && /^\d{4}-\d{2}-\d{2}$/.test(date),
    queryFn: async () => {
      const qs = new URLSearchParams({ branchId, dateFrom: date, dateTo: date });
      const rows = await apiJson<Array<{ branchId: string; date: string; slots: EffectiveSlot[] }>>(
        `/admin/slots/effective?${qs}`,
      );
      return rows.find((r) => r.branchId === branchId && r.date === date)?.slots ?? [];
    },
  });
}

export interface MailTemplate {
  id: string;
  name: string;
  subject: string;
  requiresAltBranch: boolean;
  isActive: boolean;
}

export function useMailTemplates(enabled = true) {
  return useQuery({
    // Same key as the settings mail tab so edits there refresh the drawer picker.
    queryKey: ['admin', 'ops', 'templates'],
    enabled,
    queryFn: () => apiJson<MailTemplate[]>('/admin/mail-templates'),
  });
}

/** Automatic mail templates; same key as the settings mail tab. Only id/code/name are read here. */
export function useSystemMailTemplates(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'ops', 'system-templates'],
    enabled,
    queryFn: () => apiJson<Array<{ id: string; code: string; name: string }>>('/admin/system-mail-templates'),
  });
}

export interface BouncedEmail {
  reservationId: string;
  reservationCode: string;
  branchId: string;
  reservedDate: string;
  emailBounceStatus: 'BOUNCED' | 'FAILED' | 'CORRECTED';
}

/** Unresolved bounced/failed emails (`GET /admin/emails/bounced`, untyped) for the list chip count. */
export function useBouncedEmails(branchIds: string[]) {
  return useQuery({
    queryKey: ['admin', 'reservations', 'bounced', branchIds.join(',')],
    queryFn: () =>
      apiJson<BouncedEmail[]>(`/admin/emails/bounced${branchIds.length ? `?branchIds=${branchIds.join(',')}` : ''}`),
  });
}
