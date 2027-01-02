import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { formatApiError } from '../../api/client';
import { useAdminReservations, useBranches } from '../../api/queries';
import { confirmDialog } from '../../components/ui/ConfirmDialog';
import { DateInput } from '../../components/ui/DateInput';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { RequiredMark } from '../../components/ui/RequiredMark';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { toKstDateTime } from '../../utils/kst';
import { depositLabel, providerName } from '../reservations/deposit';
import { DialogButtons } from '../reservations/DepositPanel';
import { apiJson } from '../settings/api';
import { canAwaitRefund, FEE_BEARER_LABELS, finalFee, formatMoney, MAPPING_LABELS, likelyVisitDate, mappingBody, mappingForm, SAVE_KEY, type MappingBody, type MappingForm, type SettlementRow, type Settlements, UNKNOWN_FEE } from './settlements';

const field = 'w-full rounded-lg border border-stone-300 px-2.5 py-2';
const labelText = 'font-semibold text-stone-700';
const MODES = ['LINKED', 'MANUAL', 'EXCLUDED'] as const;

/** Payments of the reservations visited in these days: a linked payment is settled on the visit date of its reservation. */
const paymentsQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ['admin', 'settlements', 'linked', from, to],
    queryFn: () => apiJson<Settlements>(`/admin/settlements?${new URLSearchParams({ from, to })}`),
  });
const paymentText = (r: SettlementRow) =>
  `${providerName(r.source) ?? '—'} ${formatMoney(r.captured, r.currency)} · ${toKstDateTime(r.chargedAt).slice(0, 10)} 매입`;

function LinkedPayments({ rows, label = '연결된 정산', testId }: { rows: SettlementRow[]; label?: string; testId: string }) {
  if (rows.length === 0) return null;
  return (
    <span className="mt-1 block text-amber-800" data-testid={testId}>
      <span className="block font-semibold">{label} {rows.length}건</span>
      {rows.map((r) => (
        <span key={r.chargeId ?? r.chargedAt} className="block">
          {paymentText(r)}
        </span>
      ))}
    </span>
  );
}

/** ADMIN only (caller gates): link one legacy charge to a reservation or a branch, or leave it out of the settlement. */
export function SettlementMappingDialog({ row, onClose }: { row: SettlementRow; onClose: () => void }) {
  const qc = useQueryClient();
  const branchesQuery = useBranches();
  const [f, setF] = useState(() => mappingForm(row));
  const set = (patch: Partial<MappingForm>) => setF((prev) => ({ ...prev, ...patch }));
  const [error, setError] = useState<string | null>(null);
  // 환불 예정 and 이미 지급함 exclude each other: while one is on, the other is disabled.
  const refundable = canAwaitRefund(f, row);
  const refundPending = f.refundPending && refundable;

  const [search, setSearch] = useState('');
  const [visitDate, setVisitDate] = useState('');
  const [query, setQuery] = useState<{ search?: string; dateFrom?: string; dateTo?: string } | null>(null);
  const found = useAdminReservations({ ...query, pageSize: 20 }, query !== null);
  const [picked, setPicked] = useState({ code: row.reservationCode, visitDate: row.reservedDate });
  // Until a search is made, those of the reservation linked now.
  const visits = query ? (found.data?.data.map((r) => r.reservedDate).sort() ?? []) : picked.visitDate && row.reservationId ? [picked.visitDate] : [];
  const payments = useQuery({ ...paymentsQuery(visits[0] ?? '', visits.at(-1) ?? ''), enabled: visits.length > 0 });
  /** The other payments already linked to a reservation. */
  const othersOf = (data: Settlements | undefined, reservationId: string) =>
    data?.rows.filter((r) => r.reservationId === reservationId && r.chargeId !== row.chargeId) ?? [];
  const checking = useRef(false);

  const save = useMutation({
    ...SAVE_KEY,
    mutationFn: (body: MappingBody) =>
      apiJson<SettlementRow>(`/admin/settlements/charges/${row.chargeId}`, { method: 'PATCH', body: JSON.stringify(body) }),
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'settlements'] });
      onClose();
    },
    onError: (err) => setError(formatApiError(err)),
  });

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const text = search.trim();
    if (!text && !visitDate) return;
    setQuery({ ...(text ? { search: text } : {}), ...(visitDate ? { dateFrom: visitDate, dateTo: visitDate } : {}) });
  }

  async function onSave() {
    const result = mappingBody(f, row);
    if ('error' in result) return setError(result.error);
    setError(null);
    // Several payments for one reservation are allowed, but only on purpose. Asked afresh: someone else may have linked one since.
    if (result.body.mapping === 'LINKED' && f.reservationId !== row.reservationId && picked.visitDate) {
      if (checking.current) return;
      checking.current = true;
      try {
        const others = othersOf(await qc.fetchQuery({ ...paymentsQuery(picked.visitDate, picked.visitDate), staleTime: 0 }), f.reservationId);
        if (
          others.length > 0 &&
          !(await confirmDialog({
            title: '이미 연결된 정산이 있습니다',
            message: `${picked.code} 예약에 연결된 정산 ${others.length}건\n${others.map(paymentText).join('\n')}\n\n이 결제도 추가로 연결하시겠습니까?`,
            confirmLabel: '추가 연결',
          }))
        )
          return;
      } catch (err) {
        return setError(formatApiError(err));
      } finally {
        checking.current = false;
      }
    }
    if (!qc.isMutating(SAVE_KEY)) save.mutate(result.body);
  }

  async function onUnmap() {
    if (!(await confirmDialog({ title: '연결 해제', message: '이 결제의 연결을 해제하고 미연결 상태로 변경하시겠습니까?', confirmLabel: '연결 해제', tone: 'danger' }))) return;
    setError(null);
    if (!qc.isMutating(SAVE_KEY)) save.mutate({ mapping: 'UNMAPPED' });
  }

  const note = (
    <label className="block space-y-1">
      <span className={labelText}>메모{f.mode === 'EXCLUDED' && <RequiredMark />}</span>
      <textarea rows={2} maxLength={1000} value={f.note} onChange={(e) => set({ note: e.target.value })} data-testid="mapping-note" className={field} />
    </label>
  );

  return (
    <ModalFrame title="선결제 연결" onClose={onClose} busy={save.isPending} testId="settlement-mapping-dialog">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl bg-stone-50 p-3" data-testid="mapping-charge">
        {(
          [
            ['매입일', toKstDateTime(row.chargedAt).slice(0, 10)],
            ['환불일', row.refundedAt ? toKstDateTime(row.refundedAt).slice(0, 10) : '—'],
            ['결제금액', formatMoney(row.captured, row.currency)],
            [
              '수수료',
              row.fee === null
                ? UNKNOWN_FEE
                : `결제 수수료 ${formatMoney(row.fee, row.currency)} − 환급 수수료 ${formatMoney(row.feeReturned, row.currency)} = 최종 수수료 ${formatMoney(finalFee(row), row.currency)}`,
            ],
            ['결제사', providerName(row.source) ?? '—'],
            ['고객명', row.customerName ?? '—'],
            ['이메일', row.customerEmail ?? '—'],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-stone-500">{k}</dt>
            <dd className="min-w-0 break-all text-stone-900">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-3 rounded-xl border border-stone-200 bg-stone-50 p-1 font-semibold">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={f.mode === m}
            onClick={() => {
              set({ mode: m });
              setError(null);
            }}
            data-testid={`mapping-mode-${m}`}
            className={`rounded-lg px-2 py-1.5 max-md:min-h-11 ${f.mode === m ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'}`}
          >
            {MAPPING_LABELS[m]}
          </button>
        ))}
      </div>

      {f.mode === 'LINKED' && (
        <div className="space-y-2">
          <form onSubmit={onSearch} className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              maxLength={120}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="예약번호 · 고객명 · 이메일"
              aria-label="예약 검색"
              data-testid="mapping-search"
              className="h-9 min-w-0 flex-1 basis-40 rounded-lg border border-stone-300 px-2.5"
            />
            <DateInput
              aria-label="방문일"
              value={visitDate}
              // The calendar opens on the value's month, on today without one. Not filled earlier: a date narrows the search by name.
              onPointerDown={() => !visitDate && setVisitDate(likelyVisitDate(row))}
              onChange={(e) => setVisitDate(e.target.value)}
              data-testid="mapping-search-date"
              className="h-9 min-w-28 rounded-lg border border-stone-300 px-2.5"
            />
            <button
              type="submit"
              disabled={!search.trim() && !visitDate}
              data-testid="mapping-search-btn"
              className="h-9 rounded-lg bg-(--fill-3) px-3 font-semibold text-stone-800 hover:bg-(--fill-2) disabled:opacity-50"
            >
              검색
            </button>
          </form>
          <p className="text-[11px] text-stone-500">방문일이 3년 이상 지난 예약은 고객명으로 검색되지 않습니다. 예약번호 또는 방문일로 검색해 주세요.</p>
          {found.error && query && (
            <p role="alert" className="text-rose-700">
              {formatApiError(found.error)}
            </p>
          )}
          {query && found.isLoading && <Spinner label="예약을 찾는 중..." className="py-4" />}
          {query && found.data && (
            <ul className="max-h-56 space-y-1 overflow-y-auto" data-testid="mapping-results">
              {found.data.data.map((r) => {
                const others = othersOf(payments.data, r.id);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      aria-pressed={f.reservationId === r.id}
                      onClick={() => {
                        set({ reservationId: r.id });
                        setPicked({ code: r.reservationCode, visitDate: r.reservedDate });
                      }}
                      data-testid={`mapping-result-${r.reservationCode}`}
                      className={`w-full rounded-lg border px-2.5 py-2 text-left ${
                        f.reservationId === r.id ? 'border-(--select-fg)/40 bg-(--select-bg) text-(--select-fg)' : 'border-stone-200 text-stone-700'
                      }`}
                    >
                      <span className="block font-semibold">
                        <span className="font-mono">{r.reservationCode}</span> · {r.guestName}
                      </span>
                      <span className="block">
                        {r.branchNameKo} · {r.reservedDate} · {r.pax}명 · 예약금 {depositLabel(r.depositStatus, r.depositAmountUsd, r.depositCapturedAmountUsd)}
                      </span>
                      <LinkedPayments rows={others} testId={`mapping-linked-${r.reservationCode}`} />
                    </button>
                  </li>
                );
              })}
              {found.data.data.length === 0 && <li className="py-2 text-center text-stone-500">검색 결과가 없습니다.</li>}
            </ul>
          )}
          {query && found.data && found.data.meta.total > found.data.data.length && (
            <p className="text-[11px] text-stone-500">
              전체 {found.data.meta.total}건 중 {found.data.data.length}건만 표시합니다. 검색어를 더 구체적으로 입력해 주세요.
            </p>
          )}
          {f.reservationId && (
            <p data-testid="mapping-picked">
              선택한 예약: <span className="font-mono font-semibold">{picked.code ?? '—'}</span>
              {!query && <LinkedPayments rows={othersOf(payments.data, f.reservationId)} label="이 예약에 연결된 다른 정산" testId="mapping-linked-others" />}
            </p>
          )}
          {note}
        </div>
      )}

      {f.mode === 'MANUAL' && (
        <div className="space-y-2">
          <p className="text-stone-500">예약을 생성하지 않고 지점만 지정합니다.</p>
          <label className="block space-y-1">
            <span className={labelText}>지점<RequiredMark /></span>
            <Select
              value={f.branchId}
              onChange={(branchId) => set({ branchId })}
              placeholder="지점 선택"
              options={(branchesQuery.data ?? []).map((b) => ({ value: b.id, label: b.nameI18n.ko }))}
              data-testid="mapping-branch"
              className="w-full rounded-lg border-stone-300 bg-white px-2.5 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span className={labelText}>고객명</span>
            <input maxLength={200} value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} data-testid="mapping-customer" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className={labelText}>방문일</span>
              <DateInput value={f.visitDate} onChange={(e) => set({ visitDate: e.target.value })} data-testid="mapping-visit-date" className={field} />
            </label>
            <label className="block space-y-1">
              <span className={labelText}>인원</span>
              {/* Text, not number: reported to drop the last digit on a Mac. mappingBody checks the range. */}
              <input inputMode="numeric" maxLength={3} value={f.pax} onChange={(e) => set({ pax: e.target.value })} data-testid="mapping-pax" className={field} />
            </label>
          </div>
          {note}
        </div>
      )}

      {f.mode === 'EXCLUDED' && note}

      <div className="space-y-2 border-t border-(--separator) pt-3">
        <label className="block space-y-1">
          <span className={labelText}>수수료를 지점이 부담</span>
          <Select
            value={f.feeBearer}
            onChange={(v) => set({ feeBearer: v as MappingForm['feeBearer'] })}
            options={Object.entries(FEE_BEARER_LABELS).map(([value, label]) => ({ value, label }))}
            data-testid="mapping-fee-bearer"
            className="w-full rounded-lg border-stone-300 bg-white px-2.5 py-2"
          />
        </label>
        {row.source === 'eximbay' && (
          <label className="block space-y-1">
            <span className={labelText}>수수료 ({row.currency})</span>
            <input
              type="number"
              min={0}
              step={0.01}
              value={f.fee}
              onChange={(e) => set({ fee: e.target.value })}
              data-testid="mapping-fee"
              className={field}
            />
            <span className="block text-[11px] text-stone-500">EXIMBAY 정산서의 수수료를 입력해 주세요. 입력하지 않으면 미확인으로 표시됩니다.</span>
          </label>
        )}
        {/* Not a <label>: only the box itself toggles, a click on the text must not change money. */}
        <div className="flex items-start gap-2 max-md:min-h-11">
          <input
            type="checkbox"
            checked={f.branchPaid}
            disabled={refundPending}
            onChange={(e) => set({ branchPaid: e.target.checked })}
            aria-labelledby="mapping-branch-paid-label"
            data-testid="mapping-branch-paid"
            className="mt-0.5 h-4 w-4 shrink-0 accent-(--select-fg)"
          />
          <span>
            <span id="mapping-branch-paid-label" className={labelText}>지점에 이미 지급함</span>
            <span className="block text-[11px] text-stone-500">수수료 공제 전 금액을 지점에 선지급한 건입니다. 지점이 낼 수수료액만 산정하며, 지급 후 고객에게 환불한 금액도 포함됩니다.</span>
          </span>
        </div>
        {refundable && (
          <div className="flex items-start gap-2 max-md:min-h-11">
            <input
              type="checkbox"
              checked={refundPending}
              disabled={f.branchPaid}
              onChange={(e) => set({ refundPending: e.target.checked })}
              aria-labelledby="mapping-refund-pending-label"
              data-testid="mapping-refund-pending"
              className="mt-0.5 h-4 w-4 shrink-0 accent-(--select-fg)"
            />
            <span>
              <span id="mapping-refund-pending-label" className={labelText}>환불 예정</span>
              <span className="block text-[11px] text-stone-500">고객에게 환불할 예정인 예약금입니다. 환불 후 최종 수수료만 산정합니다.</span>
            </span>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className={labelText}>별도 환불 금액 ({row.currency})</span>
            <input
              type="number"
              min={0.01}
              step={0.01}
              value={f.refundAmount}
              onChange={(e) => set({ refundAmount: e.target.value })}
              data-testid="mapping-refund-amount"
              className={field}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelText}>환불일</span>
            <DateInput value={f.refundedAt} onChange={(e) => set({ refundedAt: e.target.value })} data-testid="mapping-refund-date" className={field} />
          </label>
        </div>
        <p className="text-[11px] text-stone-500">결제사를 거치지 않고 계좌이체 등으로 환불한 금액을 입력해 주세요. 두 항목을 모두 비우고 저장하면 기록이 삭제됩니다.</p>
      </div>

      {error && (
        <div role="alert" data-testid="mapping-error" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          {error}
        </div>
      )}
      {row.mapping && row.mapping !== 'UNMAPPED' && (
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => void onUnmap()}
          data-testid="mapping-unmap"
          className="font-semibold text-rose-700 hover:underline disabled:opacity-50 max-md:min-h-11"
        >
          연결 해제
        </button>
      )}
      <DialogButtons busy={save.isPending} onClose={onClose} confirmLabel="저장" testId="mapping-save" onConfirm={() => void onSave()} />
    </ModalFrame>
  );
}
