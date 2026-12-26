import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, apiClient, formatApiError, unwrap } from '../../api/client';
import { queryKeys, useBookingPolicy, type BookingPolicy } from '../../api/queries';
import { depositTierErrors, sortTierInputs, type DepositTier, type DepositTierInput } from '../reservations/deposit';
import { apiJson } from './api';
import { fieldsChangedFromDefaults, type AdminBranch } from './branches';

// PayPal's authorization hold lasts ~29 days, so bookings further out than 21 days are refused while it is on.
export const PAYPAL_MAX_ADVANCE_DAYS = 21;

// Order and wording per the owner (2026-12-18): request cutoff + booking window, then guest change + cancel cutoffs.
// Units sit next to the input (prefix/suffix), never in the label.
type NumberField = Exclude<keyof BookingPolicy, 'depositTiers'>;
const FIELDS: Array<{ name: NumberField; label: string; prefix: string; suffix: string; min: number; max: number }> = [
  { name: 'bookingCutoffHours', label: '예약 요청 마감', prefix: '방문', suffix: '시간 전', min: 0, max: 720 },
  { name: 'maxAdvanceDays', label: '예약 가능 기간', prefix: '오늘부터', suffix: '일 후까지', min: 1, max: 30 },
  { name: 'modifyCutoffMinutes', label: '고객 변경 마감', prefix: '방문', suffix: '분 전', min: 0, max: 43200 },
  { name: 'cancelCutoffMinutes', label: '고객 취소 마감', prefix: '방문', suffix: '분 전', min: 0, max: 43200 },
];

// Server limits for the deposit tier table (owner decision 2026.12.26: every tier is editable).
const MAX_TIERS = 20;
const MAX_TIER_PAX = 79;

type TierRow = DepositTierInput & { id: number };
const toInput = (t: DepositTier, id: number): TierRow => ({ id, minPax: String(t.minPax), maxPax: String(t.maxPax), amountUsd: String(t.amountUsd) });
const toTier = (r: DepositTierInput): DepositTier => ({ minPax: Number(r.minPax), maxPax: Number(r.maxPax), amountUsd: Number(r.amountUsd) });
// Desktop number inputs carry a spin button, so widths leave room for it: 2-digit pax, 5-digit amount ($10,000).
const paxInputCls = 'w-[7ch] rounded-lg border px-2 py-1.5 text-right';
const amountInputCls = 'w-[11ch] rounded-lg border px-2 py-1.5 text-right';

/** Booking rules shared by every branch: everyone reads (`GET /public/booking-policy`), ADMIN edits (`PATCH /admin/booking-policy`). */
export function BookingPolicyForm({
  branches,
  canEdit,
  onDirtyChange,
  onResult,
}: {
  /** The settings page's branch list (MANAGER: assigned branches only); the biggest maxPax should sit inside a tier. */
  branches: AdminBranch[];
  canEdit: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onResult: (msg: string | null, err: string | null) => void;
}) {
  const qc = useQueryClient();
  const q = useBookingPolicy();
  // Same cache PaymentProvidersTab invalidates, so switching provider updates the limit here.
  const providersQ = useQuery({
    queryKey: ['admin', 'ops', 'payment-providers'],
    queryFn: () => apiJson<Array<{ code: string; enabled: boolean }>>('/admin/payment-providers'),
    enabled: canEdit, // ADMIN-only endpoint; the PayPal limit only matters when editing
  });
  const paypalOn = !!providersQ.data?.some((p) => p.code === 'paypal' && p.enabled);
  // A stored value above 21 (e.g. seeded before PayPal) stays keepable, but can only be lowered.
  const maxDays = paypalOn ? Math.max(PAYPAL_MAX_ADVANCE_DAYS, q.data?.maxAdvanceDays ?? 0) : 30;
  const [fieldsDirty, setFieldsDirty] = useState(false);
  // Bumped by [되돌리기] to remount the uncontrolled inputs with the server values.
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const nextId = useRef(0);
  const [tiers, setTiers] = useState<TierRow[]>([]);
  const serverTiers = q.data?.depositTiers ?? [];
  const tierErrors = depositTierErrors(tiers);
  const tiersInvalid = tierErrors.some(Boolean);
  const tiersDirty = JSON.stringify(tiers.map(toTier)) !== JSON.stringify(serverTiers);
  const dirty = fieldsDirty || tiersDirty;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  // A refetch remounts the inputs with the new server values (key below), which are clean; the tier table resets to them too.
  const resetToServer = () => {
    setFieldsDirty(false);
    setTiers(sortTierInputs((q.data?.depositTiers ?? []).map((t) => toInput(t, nextId.current++))));
  };
  useEffect(resetToServer, [q.data]);
  function revert() {
    resetToServer();
    setRevision((n) => n + 1);
  }

  const setTier = (id: number, key: keyof DepositTierInput, v: string) =>
    setTiers((rows) => rows.map((r) => (r.id === id ? { ...r, [key]: v } : r)));
  // Re-sort when a start field is left, not on each keystroke, so the row being typed in does not jump.
  const resortTiers = () => setTiers((rows) => sortTierInputs(rows));
  const lastMax = tiers.reduce((m, r) => Math.max(m, Number(r.maxPax) || 0), 0);
  const canAddTier = tiers.length < MAX_TIERS && lastMax < MAX_TIER_PAX;
  // Warn (never block) when the biggest branch party falls outside every tier, as typed: that party pays no deposit.
  const biggest = branches.reduce<AdminBranch | undefined>((b, x) => (!b || x.maxPax > b.maxPax ? x : b), undefined);
  const biggestUncovered = !!biggest && !tiers.some((r) => Number(r.minPax) <= biggest.maxPax && biggest.maxPax <= Number(r.maxPax));
  // Gaps between filled rows (not below the first: small parties are free on purpose) also pay no deposit; warn, never block.
  let reach = 0;
  const tierGaps: string[] = [];
  for (const r of sortTierInputs(tiers.filter((r) => r.minPax.trim() !== '' && r.maxPax.trim() !== '' && !isNaN(+r.minPax) && !isNaN(+r.maxPax)))) {
    const [a, b] = [reach + 1, Number(r.minPax) - 1];
    if (reach && a <= b) tierGaps.push(a === b ? `${a}명` : `${a}~${b}명`);
    reach = Math.max(reach, Number(r.maxPax));
  }
  function addTier() {
    const minPax = lastMax + 1;
    setTiers((rows) => [...sortTierInputs(rows), { id: nextId.current++, minPax: String(minPax), maxPax: String(Math.min(minPax + 9, MAX_TIER_PAX)), amountUsd: '' }]);
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dirty || saving || tiersInvalid || !q.data) return;
    const current = q.data;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    onResult(null, null);
    try {
      // Only changed fields: the api checks the PayPal limit only when maxAdvanceDays is sent.
      const body: Partial<BookingPolicy> = Object.fromEntries(
        FIELDS.map((f) => [f.name, Number(fd.get(f.name))]).filter(([name, v]) => current[name as NumberField] !== v),
      );
      // The tier table is a full replacement, sent only when it changed.
      if (tiersDirty) body.depositTiers = sortTierInputs(tiers).map(toTier);
      unwrap(await apiClient.PATCH('/api/v1/admin/booking-policy', { body }));
      await qc.invalidateQueries({ queryKey: queryKeys.bookingPolicy });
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
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={revert}
              disabled={!dirty || saving}
              data-testid="booking-policy-revert"
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              되돌리기
            </button>
            <button
              type="submit"
              disabled={!dirty || saving || tiersInvalid}
              data-testid="booking-policy-save"
              className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#731F2B] disabled:opacity-50"
            >
              {saving ? '저장 중...' : '저장'}
            </button>
          </div>
        )}
      </div>
      <fieldset
        key={`${JSON.stringify(q.data)}:${revision}`}
        disabled={saving || !canEdit}
        onChange={(e) => setFieldsDirty(fieldsChangedFromDefaults(e.currentTarget))}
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
                aria-label={`${f.label}: ${[f.prefix, 'N', f.suffix].filter(Boolean).join(' ')}`}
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
        <section data-testid="deposit-tiers" aria-labelledby="deposit-tiers-title" className="space-y-2 border-t border-stone-100 pt-3 sm:col-span-2">
          <h3 id="deposit-tiers-title" className="font-semibold text-stone-700">
            예약금 구간
          </h3>
          {tiers.length === 0 && <p className="text-stone-500">설정된 구간이 없습니다. 모든 예약에 예약금이 없습니다.</p>}
          {tiers.length > 0 && (
            <table className="text-left text-stone-700">
              <thead className="text-stone-500">
                <tr>
                  <th className="py-1 pr-4 font-semibold whitespace-nowrap">인원</th>
                  <th className="py-1 pr-2 font-semibold whitespace-nowrap">예약금 (USD)</th>
                  {canEdit && (
                    <th className="py-1 font-semibold">삭제</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {tiers.map((r, i) => {
                  const n = i + 1;
                  const error = tierErrors[i];
                  const border = error ? 'border-red-400' : 'border-stone-200';
                  return (
                    <Fragment key={r.id}>
                      <tr data-testid="deposit-tier-row">
                        <td className="py-1 pr-4 whitespace-nowrap">
                          <input
                            type="number"
                            inputMode="numeric"
                            aria-label={`${n}번째 구간 시작 인원`}
                            aria-invalid={!!error}
                            value={r.minPax}
                            onChange={(e) => setTier(r.id, 'minPax', e.target.value)}
                            onBlur={resortTiers}
                            className={`${paxInputCls} ${border}`}
                          />
                          <span aria-hidden="true"> ~ </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            aria-label={`${n}번째 구간 끝 인원`}
                            aria-invalid={!!error}
                            value={r.maxPax}
                            onChange={(e) => setTier(r.id, 'maxPax', e.target.value)}
                            className={`${paxInputCls} ${border}`}
                          />
                          <span aria-hidden="true"> 명</span>
                        </td>
                        <td className="py-1 pr-2 whitespace-nowrap">
                          <span aria-hidden="true">$ </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            aria-label={`${n}번째 구간 금액(USD)`}
                            aria-invalid={!!error}
                            value={r.amountUsd}
                            onChange={(e) => setTier(r.id, 'amountUsd', e.target.value)}
                            className={`${amountInputCls} ${border}`}
                          />
                        </td>
                        {canEdit && (
                          <td className="py-1 text-center">
                            <button
                              type="button"
                              aria-label={`${n}번째 구간 삭제`}
                              data-testid="deposit-tier-delete"
                              onClick={() => setTiers((rows) => rows.filter((x) => x.id !== r.id))}
                              className="rounded p-1 text-rose-600 hover:bg-rose-50"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                      {error && (
                        <tr>
                          <td colSpan={3} className="pb-1">
                            <p role="alert" data-testid="deposit-tier-error" className="text-red-700">
                              {error}
                            </p>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
          {tierGaps.length > 0 && (
            <p data-testid="deposit-tier-gap-warning" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              {tierGaps.join(', ')}은 예약금 구간이 없어 예약금 없이 예약됩니다.
            </p>
          )}
          {biggestUncovered && (
            <p data-testid="deposit-tier-max-pax-warning" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              지점 최대 인원 {biggest.maxPax}명({biggest.nameI18n.ko})이 예약금 구간에 포함되지 않습니다. 구간 밖 인원은 예약금 없이 예약됩니다.
            </p>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={addTier}
              disabled={!canAddTier}
              data-testid="deposit-tier-add"
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              + 구간 추가
            </button>
          )}
          <p data-testid="booking-policy-deposit-help" className="text-stone-500">
            구간 밖 인원은 예약금이 없습니다. 변경은 이후 새 예약·인원 변경부터 적용되며, 기존 예약의 예약금은 그대로입니다.
          </p>
        </section>
      </fieldset>
    </form>
  );
}
