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

const FIELDS: Array<{ name: keyof BookingPolicy; label: string; min: number; max: number }> = [
  { name: 'bookingCutoffHours', label: '예약 마감 (시간 전)', min: 0, max: 720 },
  { name: 'modifyCutoffMinutes', label: '고객 변경 마감 (분 전)', min: 0, max: 43200 },
  { name: 'cancelCutoffMinutes', label: '고객 취소 마감 (분 전)', min: 0, max: 43200 },
  { name: 'maxAdvanceDays', label: '사전예약 최대일', min: 1, max: 30 },
];

/** Booking rules shared by every branch (ADMIN only): `GET /public/booking-policy`, `PATCH /admin/booking-policy`. */
export function BookingPolicyForm({
  onDirtyChange,
  onResult,
}: {
  onDirtyChange: (dirty: boolean) => void;
  onResult: (msg: string | null, err: string | null) => void;
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: async () => unwrap(await apiClient.GET('/api/v1/public/booking-policy')).data });
  // Same cache PaymentProvidersTab invalidates, so switching provider updates the limit here.
  const providersQ = useQuery({
    queryKey: ['admin', 'ops', 'payment-providers'],
    queryFn: () => apiJson<Array<{ code: string; enabled: boolean }>>('/admin/payment-providers'),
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
    <form onSubmit={(e) => void save(e)} data-testid="booking-policy" className="rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <span className="text-sm font-bold text-stone-900">예약 정책 (전 지점 공통)</span>
          <p className="text-stone-500">모든 지점에 공통으로 적용됩니다. 최대 인원은 지점별로 설정합니다.</p>
        </div>
        <button
          type="submit"
          disabled={!dirty || saving}
          data-testid="booking-policy-save"
          className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#731F2B] disabled:opacity-50"
        >
          {saving ? '저장 중...' : '저장'}
        </button>
      </div>
      <fieldset
        key={JSON.stringify(q.data)}
        disabled={saving}
        onChange={(e) => setDirty(fieldsChangedFromDefaults(e.currentTarget))}
        className="grid gap-3 disabled:opacity-80 sm:grid-cols-4"
      >
        {FIELDS.map((f) => (
          <label key={f.name} className="space-y-1">
            <span className="text-stone-500">{f.label}</span>
            <input
              type="number"
              name={f.name}
              required
              min={f.min}
              max={f.name === 'maxAdvanceDays' ? maxDays : f.max}
              defaultValue={q.data[f.name]}
              // Clamp while typing so a value over the PayPal limit can never be entered.
              onInput={
                f.name === 'maxAdvanceDays'
                  ? (e) => {
                      if (Number(e.currentTarget.value) > maxDays) e.currentTarget.value = String(maxDays);
                    }
                  : undefined
              }
              className="w-full rounded-lg border border-stone-200 px-2 py-1.5"
            />
          </label>
        ))}
      </fieldset>
      {paypalOn && (
        <p data-testid="booking-policy-paypal-note" className="mt-2 text-amber-800">
          PayPal 사용 중에는 PayPal 가승인 유지기간(약 29일) 때문에 최대 21일까지만 설정할 수 있습니다.
        </p>
      )}
    </form>
  );
}
