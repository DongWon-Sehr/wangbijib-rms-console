import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { formatApiError } from '../../api/client';
import { DateInput } from '../../components/ui/DateInput';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { Spinner } from '../../components/ui/Spinner';
import { DialogButtons } from '../reservations/DepositPanel';
import { apiJson } from '../settings/api';
import { formatMoney, SAVE_KEY } from './settlements';
import { BLOCKER_LABELS, formatKrw, lastWeekday, monthLabel, monthList, type ConfirmBody, type ConfirmItem, type ConfirmMonth, type ConfirmResult } from './statements';

const field = 'h-9 w-full rounded-lg border border-stone-300 px-2.5';
const post = (body: ConfirmBody) => apiJson<ConfirmResult>('/admin/settlements/confirm', { method: 'POST', body: JSON.stringify(body) });

const owed = (pay: string | null, due: string | null) =>
  [pay && `지점이 받을 정산액 ${pay}`, due && `지점이 낼 수수료액 ${due}`].filter(Boolean).join(' · ') || '정산 금액 없음';
const itemAmounts = (i: ConfirmItem) =>
  i.amounts
    .filter((a) => a.payToBranch || a.dueFromBranch)
    .map((a) => owed(a.payToBranch ? formatMoney(a.payToBranch, a.currency) : null, a.dueFromBranch ? formatMoney(a.dueFromBranch, a.currency) : null))
    .join(' / ') || '정산 금액 없음';
/** The API takes at most 4 decimals. */
const validRate = (v: string) => /^\d{1,6}(\.\d{1,4})?$/.test(v) && Number(v) > 0;
const krw = (items: ConfirmItem[], complete: boolean) => {
  if (items.some((i) => i.payToBranchKrw === null || i.dueFromBranchKrw === null)) return complete ? '확정 불가 내역을 처리하면 원화 금액이 표시됩니다' : '환율을 입력하면 원화 금액이 표시됩니다';
  const sum = (pick: (i: ConfirmItem) => number | null) => items.reduce((t, i) => t + (pick(i) ?? 0), 0);
  const [pay, due] = [sum((i) => i.payToBranchKrw), sum((i) => i.dueFromBranchKrw)];
  return owed(pay ? formatKrw(pay) : null, due ? formatKrw(due) : null);
};

/** ADMIN only (caller gates): ended months of the given branches, all or none, or of every branch still open without `branchIds`.
 *  Amounts always come from the server's dry run with the rates on screen; confirming waits for it. */
export function ConfirmSettlementDialog({ months, branchIds, onClose }: { months: string[]; branchIds?: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  // What was typed; anything else is the server's or the default value.
  const [typed, setTyped] = useState<Record<string, { rateDate?: string; rates?: Record<string, string> }>>({});
  const [sent, setSent] = useState<ConfirmMonth[]>(() => months.map((month) => ({ month })));
  const many = months.length > 1;

  const preview = useQuery({
    queryKey: ['admin', 'settlements', 'confirm-preview', branchIds, sent],
    queryFn: () => post({ dryRun: true, ...(branchIds ? { branchIds } : {}), months: sent }),
    placeholderData: keepPreviousData,
    gcTime: 0,
    retry: false,
  });
  const infos = preview.data?.months ?? [];
  const items = preview.data?.items ?? [];

  const forms = infos.map((info) => ({
    month: info.month,
    rateDate: typed[info.month]?.rateDate ?? info.rateDate ?? lastWeekday(info.month),
    rates: info.currencies.map((c) => [c, typed[info.month]?.rates?.[c] ?? String(info.rates[c] ?? '')] as const),
  }));
  const next: ConfirmMonth[] = forms.map((f) => ({
    month: f.month,
    rateDate: f.rateDate,
    rates: Object.fromEntries(f.rates.filter(([, v]) => validRate(v)).map(([c, v]) => [c, Number(v)])),
  }));
  const type = (month: string, patch: { rateDate?: string; rates?: Record<string, string> }) =>
    setTyped((t) => ({ ...t, [month]: { ...t[month], ...patch, rates: { ...t[month]?.rates, ...patch.rates } } }));
  const nextKey = JSON.stringify(next);
  const complete = forms.every((f) => !!f.rateDate && f.rates.every(([, v]) => validRate(v)));
  const synced = !preview.isFetching && !preview.isPlaceholderData && nextKey === JSON.stringify(sent);
  const loaded = forms.length > 0;
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => setSent(JSON.parse(nextKey) as ConfirmMonth[]), 400);
    return () => clearTimeout(timer);
  }, [loaded, nextKey]);

  const save = useMutation({
    ...SAVE_KEY,
    mutationFn: () =>
      post({
        dryRun: false,
        ...(branchIds ? { branchIds } : {}),
        months: next,
        // Never null here: saving waits for every rate and a preview without blockers.
        expected: items.map((i) => ({ month: i.month, branchId: i.branchId, payToBranchKrw: i.payToBranchKrw!, dueFromBranchKrw: i.dueFromBranchKrw! })),
      }),
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'settlements'] });
      onClose();
    },
    // The amounts or blockers may have changed since the preview.
    onError: () => void preview.refetch(),
  });

  const blocked = items.filter((i) => i.blockers.length > 0);
  const error = save.error ?? preview.error;
  const unmapped = infos.reduce((n, i) => n + i.unmappedCount, 0);
  return (
    <ModalFrame title={many ? '정산 확정' : `${monthLabel(months[0]!)} 정산 확정`} onClose={onClose} busy={save.isPending} testId="settlement-confirm-dialog">
      {many && <p className="font-semibold text-stone-900">{monthList(months)} ({months.length}개월)</p>}
      <p className="text-stone-600">확정 시 정산 금액과 환율이 고정됩니다. 이후 변경된 내역은 다음 정산 조정 금액으로 반영됩니다.</p>
      {preview.isLoading && <Spinner label="정산 금액을 계산하는 중..." className="py-6" />}
      {preview.data && items.length === 0 && <p className="py-4 text-center text-stone-500">확정할 정산이 없습니다.</p>}
      {blocked.length > 0 && (
        <div role="alert" data-testid="confirm-blocked" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          <p className="font-semibold">다음 내역을 먼저 처리해야 확정할 수 있습니다.</p>
          <ul className="mt-1 space-y-0.5">
            {blocked.flatMap((i) =>
              i.blockers.map((b, n) => (
                <li key={`${i.month}-${i.branchId}-${n}`}>
                  {many && `${monthLabel(i.month)} · `}
                  {i.branchNameKo} · <span className="font-mono">{b.reservationCode ?? '예약번호 없는 결제'}</span> · {BLOCKER_LABELS[b.reason]}
                </li>
              )),
            )}
          </ul>
        </div>
      )}
      {items.length > 0 && (
        <>
          <div className={many ? 'divide-y divide-stone-100' : ''}>
            {forms.map((f) => (
              <div key={f.month} data-testid={`confirm-month-${f.month}`} className={many ? 'py-2 first:pt-0' : ''}>
                {many && <p className="mb-1 font-semibold text-stone-900">{monthLabel(f.month)}</p>}
                <div className="grid grid-cols-2 gap-2">
                  {f.rates.map(([c, v]) => (
                    <label key={c} className="block space-y-1">
                      <span className="font-semibold text-stone-700">환율 (1 {c})</span>
                      <span className="relative block">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={v}
                          disabled={save.isPending}
                          onChange={(e) => type(f.month, { rates: { [c]: e.target.value } })}
                          data-testid={`confirm-rate-${c}`}
                          className={`${field} pr-8`}
                        />
                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-stone-500">원</span>
                      </span>
                    </label>
                  ))}
                  <label className="block space-y-1">
                    <span className="font-semibold text-stone-700">환율 기준일</span>
                    <DateInput
                      value={f.rateDate}
                      disabled={save.isPending}
                      onChange={(e) => type(f.month, { rateDate: e.target.value })}
                      data-testid="confirm-rate-date"
                      className={field}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
          <p data-testid="confirm-krw" className="font-semibold text-stone-900">{synced || !complete ? krw(items, complete) : '계산 중...'}</p>
          {unmapped > 0 && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-800">
              지점 미연결 결제 {unmapped}건을 처리해야 확정할 수 있습니다.
            </p>
          )}
          <details open>
            <summary className="cursor-pointer text-stone-600">{many ? '월별·지점별 내역' : `지점 ${items.length}곳`}</summary>
            <ul className="mt-1 divide-y divide-stone-100">
              {items.map((i) => (
                <li key={`${i.month}-${i.branchId}`} className="py-1.5">
                  <span className="block font-medium text-stone-800">{many && `${monthLabel(i.month)} · `}{i.branchNameKo}</span>
                  <span className="block text-stone-600">
                    {itemAmounts(i)} · {i.count}건{i.adjustmentCount > 0 && ` · 이전 달 조정 ${i.adjustmentCount}건`}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      {error && (
        <div role="alert" data-testid="confirm-error" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          {formatApiError(error)}
        </div>
      )}
      <DialogButtons
        busy={save.isPending}
        disabled={items.length === 0 || blocked.length > 0 || unmapped > 0 || !complete || !synced || !!preview.error}
        onClose={onClose}
        confirmLabel="확정"
        testId="confirm-save"
        onConfirm={() => {
          if (!qc.isMutating(SAVE_KEY)) save.mutate();
        }}
      />
    </ModalFrame>
  );
}
