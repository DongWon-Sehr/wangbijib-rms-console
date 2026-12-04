import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, unwrap } from './client';
import type { paths } from './schema';

export type AdminMe =
  paths['/api/v1/admin/auth/me']['get']['responses']['200']['content']['application/json']['data'];
export type PublicBranch =
  paths['/api/v1/public/branches']['get']['responses']['200']['content']['application/json']['data'][number];
export type AdminReservationSummary =
  paths['/api/v1/admin/reservations']['get']['responses']['200']['content']['application/json']['data'][number];
export type AdminReservationDetail =
  paths['/api/v1/admin/reservations/{id}']['get']['responses']['200']['content']['application/json']['data'];
export type AdminCalendarData =
  paths['/api/v1/admin/calendar']['get']['responses']['200']['content']['application/json']['data'];

export type ListReservationsQuery = NonNullable<
  paths['/api/v1/admin/reservations']['get']['parameters']['query']
>;
export type CalendarQuery = NonNullable<
  paths['/api/v1/admin/calendar']['get']['parameters']['query']
>;

export const queryKeys = {
  me: ['admin', 'me'] as const,
  branches: ['public', 'branches'] as const,
  reservations: (q: ListReservationsQuery) => ['admin', 'reservations', q] as const,
  reservation: (id: string) => ['admin', 'reservation', id] as const,
  calendar: (q: CalendarQuery) => ['admin', 'calendar', q] as const,
};

export function useAdminMe() {
  return useQuery({
    queryKey: queryKeys.me,
    retry: false,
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

export function useAdminReservations(query: ListReservationsQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.reservations(query),
    enabled,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/reservations', {
        params: { query },
      });
      return unwrap(res);
    },
  });
}

export function useAdminReservationDetail(id: string | null) {
  return useQuery({
    queryKey: queryKeys.reservation(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/reservations/{id}', {
        params: { path: { id: id! } },
      });
      return unwrap(res).data;
    },
  });
}

export function useAdminCalendar(query: CalendarQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.calendar(query),
    enabled,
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
      void qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
      void qc.invalidateQueries({ queryKey: queryKeys.reservation(id) });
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
