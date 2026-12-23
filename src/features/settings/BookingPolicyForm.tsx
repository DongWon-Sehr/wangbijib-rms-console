import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiClient, formatApiError, unwrap } from '../../api/client';
import type { paths } from '../../api/schema';
import { apiJson } from './api';
import { fieldsChangedFromDefaults } from './branches';

type BookingPolicy = paths['/api/v1/public/booking-policy']['get']['responses'][200]['content']['application/json']['data'];
const KEY = ['public', 'booking-policy'];
// PayPal's authorization hold lasts ~29 days, so bookings further out than 21 days are refused while it is on.
export const PAYPAL_MAX_ADVANCE_DAYS = 21;

// Order and wording per the owner (2026-12-18): request cutoff + booking window, then guest change + cancel cutoffs.
// Units sit next to the input (prefix/suffix), never in the label.
const FIELDS: Array<{ name: keyof BookingPolicy; label: string; prefix: string; suffix: string; min: number; max: number }> = [
  { name: 'bookingCutoffHours', label: '예약 요청 마감', prefix: '방문', suffix: '시간 전', min: 0, max: 720 },
  { name: 'maxAdvanceDays', label: '예약 가능 기간', prefix: '오늘부터', suffix: '일 후까지', min: 1, max: 30 },
  { name: 'modifyCutoffMinutes', label: '고객 변경 마감', prefix: '방문', suffix: '분 전', min: 0, max: 43200 },
  { name: 'cancelCutoffMinutes', label: '고객 취소 마감', prefix: '방문', suffix: '분 전', min: 0, max: 43200 },
];

/** Booking rules shared by every branch: everyone reads (`GET /public/booking-policy`), ADMIN edits (`PATCH /admin/booking-policy`). */
export function BookingPolicyForm({
  canEdit,
  onDirtyChange,
  onResult,
}: {
  canEdit: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onResult: (msg: string | null, err: string | null) => void;
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: async () => unwrap(await apiClient.GET('/api/v1/public/booking-policy')).data });
  // Same cache PaymentProvidersTab invalidates, so switching provider updates the limit here.
  const providersQ = useQuery({
    queryKey: ['admin', 'ops', 'payment-providers'],
    queryFn: () => apiJson<Array<{ code: string; enabled: boolean }>>('/admin/payment-providers'),
    enabled: canEdit, // ADMIN-only endpoint; the PayPal limit only matters when editing
  });
  const paypalOn = !!providersQ.data?.some((p) => p.code === 'paypal' && p.enabled);
  // A stored value above 21 (e.g. seeded before PayPal) stays keepable, but can only be lowered.
  const maxDays = paypalOn ? Math.max(PAYPAL_MAX_ADVANCE_DAYS, q.data?.maxAdvanceDays ?? 0) : 30;
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  // A refetch remounts the inputs with the new server values (key below), which are clean.
  useEffect(() => setDirty(false), [q.data]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dirty || saving || !q.data) return;
    const current = q.data;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    onResult(null, null);
    try {
      // Only changed fields: the api checks the PayPal limit only when maxAdvanceDays is sent.
      const body: Partial<BookingPolicy> = Object.fromEntries(
        FIELDS.map((f) => [f.name, Number(fd.get(f.name))]).filter(([name, v]) => current[name as keyof BookingPolicy] !== v),
      );
      unwrap(await apiClient.PATCH('/api/v1/admin/booking-policy', { body }));
      await qc.invalidateQueries({ queryKey: KEY });
      onResult('예약 정책을 저장했습니다. 모든 지점에 적용됩니다.', null);
    } catch (err) {
      // PayPal was switched on elsewhere: refresh the provider list so the limit and note update now.
      if (err instanceof ApiError && (err.status === 409 || err.details?.reason === 'PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED')) {
        void qc.invalidateQueries({ queryKey: ['admin', 'ops', 'payment-providers'] });
      }
      onResult(null, formatApiError(err));
    } finally {
      setSaving(false);
    }
  }

  if (!q.data) return null;
  return (
    <form onSubmit={(e) => void save(e)} data-testid="booking-policy" className="rounded-2xl border border-(--separator) bg-white p-4 text-xs">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <span className="text-sm font-bold text-stone-900">예약 정책 (전 지점 공통)</span>
          <p className="text-stone-500">
            모든 지점에 공통으로 적용됩니다. 최대 인원은 지점별로 설정합니다.{!canEdit && ' (읽기 전용 — ADMIN 만 수정)'}
          </p>
        </div>
        {canEdit && (
          <button
            type="submit"
            disabled={!dirty || saving}
            data-testid="booking-policy-save"
            className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#731F2B] disabled:opacity-50"
          >
            {saving ? '저장 중...' : '저장'}
          </button>
        )}
      </div>
      <fieldset
        key={JSON.stringify(q.data)}
        disabled={saving || !canEdit}
        onChange={(e) => setDirty(fieldsChangedFromDefaults(e.currentTarget))}
        className="grid gap-x-6 gap-y-3 disabled:opacity-80 sm:grid-cols-2"
      >
        {FIELDS.map((f) => (
          <div key={f.name} className="space-y-1">
            <label htmlFor={`policy-${f.name}`} className="block text-stone-500">
              {f.label}
            </label>
            <div className="flex items-center gap-1.5 text-stone-700">
              <span aria-hidden="true">{f.prefix}</span>
              <input
                id={`policy-${f.name}`}
                type="number"
                name={f.name}
                required
                min={f.min}
                max={f.name === 'maxAdvanceDays' ? maxDays : f.max}
                defaultValue={q.data![f.name]}
                aria-label={`${f.label}: ${f.prefix} N ${f.suffix}`}
                aria-describedby={f.name === 'maxAdvanceDays' && paypalOn ? 'booking-policy-paypal-note' : undefined}
                // A value over the limit (PayPal: 21) can be typed; saving is blocked by `max` and the form shakes (motion.ts).
                className="w-[7ch] rounded-lg border border-stone-200 px-2 py-1.5 text-right"
              />
              <span aria-hidden="true">{f.suffix}</span>
            </div>
            {f.name === 'maxAdvanceDays' && paypalOn && (
              <p id="booking-policy-paypal-note" data-testid="booking-policy-paypal-note" className="text-amber-800">
                PayPal 사용 중에는 가승인 유지기간(약 29일) 때문에 예약 가능 기간을 최대 {PAYPAL_MAX_ADVANCE_DAYS}일까지만 설정할 수 있습니다.
              </p>
            )}
          </div>
        ))}
      </fieldset>
    </form>
  );
}
