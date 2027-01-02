import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Fragment, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatApiError } from '../../api/client';
import { useBranches, type AdminMe } from '../../api/queries';
import { BranchMultiSelect, selectionFromParam, selectionToParam } from '../../components/ui/BranchMultiSelect';
import { Spinner } from '../../components/ui/Spinner';
import { shortBranchName } from '../../utils/branchName';
import { getTodayKst, toKstDateTime } from '../../utils/kst';
import { useIsPc } from '../../utils/useIsPc';
import { useCan } from '../auth/useCan';
import { providerName } from '../reservations/deposit';
import { apiJson } from '../settings/api';
import { parsePeriod, defaultPeriod, periodRange } from './settlementPeriod';
import { SettlementPeriodPicker } from './SettlementPeriodPicker';
import { ConfirmSettlementDialog } from './ConfirmSettlementDialog';
import { MonthBoard, useSettlementMonths } from './MonthBoard';
import { SettlementMappingDialog } from './SettlementMappingDialog';
import { StatementActionDialog, type StatementAction } from './StatementActionDialog';
import { branchState, downloadStatement, settlementMonths, STATUS_STYLE, type Statement } from './statements';
import { awaitsRefund, feeBearerText, formatAmount, formatOwed, MAPPING_LABELS, reasonText, shownFee, totalCells, type SettlementRow, type Settlements, type SettlementTotal } from './settlements';
import { card, StatsFilterBar, Table, useStatsFilters } from '../analytics/StatsFilters';

// Numbers and their headers to the right, everything else centered.
const numCell = 'whitespace-nowrap px-[3px] py-2 text-right font-mono';
const textCell = 'whitespace-nowrap px-[3px] py-2 text-center';

// The [지점] filter of the per-charge list: charges without a branch are one more choice (ADMIN only).
const UNASSIGNED = { id: 'unassigned', slug: 'unassigned', nameI18n: { ko: '지점 미연결', en: 'Unassigned' } };
// The line break shows in table headers only, so every column fits at 1280px.
const PAY_LABEL = '지점이 받을\n정산액';
const DUE_LABEL = '지점이 낼\n수수료액';

function SumCell({ cell, note }: { cell: { text: string; excluded: number }; note?: string | false }) {
  return (
    <td className={numCell}>
      {cell.text}
      {cell.excluded > 0 && <span className="block text-[11px] text-amber-700">미확인 {cell.excluded}건 제외</span>}
      {note && <span className="block text-[11px] whitespace-pre text-stone-500">{note}</span>}
    </td>
  );
}

const smallBtn = 'rounded-lg bg-(--fill-3) px-2.5 py-1.5 font-semibold text-stone-800 hover:bg-(--fill-2) disabled:opacity-50';
/** PC only (owner's decision). Below `md` a notice replaces the page and nothing is requested; the dialogs stay open there,
 *  so narrowing the window does not lose what was typed. */
export function SettlementsPage({ me }: { me: AdminMe }) {
  const isPc = useIsPc();
  const { isAdmin } = useCan(me);
  const location = useLocation();
  const branchesQuery = useBranches();
  const filters = useStatsFilters(me);
  const { params, setParams, branchParam, noneSelected, permittedBranches } = filters;
  // `?unit=month|half|year|range&period=2026-12|2026-H2|2026|2025-11~2026-11`, absent = last month (KST). The day-based params of 예약현황 통계 are not used here.
  const today = getTodayKst();
  const period = parsePeriod(params.get('unit'), params.get('period'), today);
  const { from, to } = periodRange(period);
  const unmappedOnly = isAdmin && params.get('unmapped') === '1';
  const [editing, setEditing] = useState<SettlementRow | null>(null);
  const isMonth = period.unit === 'month';
  const open = today <= to;
  /** `branchIds` absent = every branch still open. */
  const [confirming, setConfirming] = useState<{ months: string[]; branchIds?: string[] } | null>(null);
  const [acting, setActing] = useState<{ action: StatementAction; statements: Statement[] } | null>(null);
  const download = useMutation({ mutationFn: (b: { id: string; name: string }) => downloadStatement(b, period), retry: false });

  const q = useQuery({
    queryKey: ['admin', 'settlements', from, to, branchParam],
    enabled: isPc && !noneSelected,
    placeholderData: keepPreviousData,
    queryFn: () => {
      const qs = new URLSearchParams({ from, to });
      // Empty = every branch the user may see (ADMIN also gets 지점 미연결); the API scopes MANAGER itself.
      if (branchParam) qs.set('branchIds', branchParam);
      return apiJson<Settlements>(`/admin/settlements?${qs}`);
    },
  });

  const board = useSettlementMonths(isPc && isAdmin);
  const listRef = useRef<HTMLDivElement>(null);

  const d = q.data;
  // The API already hides these from MANAGER; the screen does not rely on it.
  const branches = (d?.branches ?? []).filter((b) => isAdmin || b.branchId);
  const statements = d?.statements ?? [];
  /** Changes in earlier confirmed months that a confirmation of this month takes along; the API fills it for the last ended month, or the one on screen. */
  const pendingCount = (id: string | null) => d?.pendingAdjustments?.find((p) => p.branchId === id)?.count ?? 0;
  const months = settlementMonths(d?.rows ?? [], statements, d?.pendingAdjustments ?? []);
  /** Something to settle, an earlier-month adjustment or a statement: gets a row even without payments. */
  const settles = (id: string | null) => id !== null && [...months.values()].some((m) => m.has(id));
  const stateOf = (id: string) => branchState(id, months, today.slice(0, 7));
  /** Ended months on screen that some branch still has to confirm. */
  const todo = [...new Set(branches.flatMap((b) => (b.branchId ? stateOf(b.branchId).todo : [])))].sort();
  // From the month board: unlike `rows` it does not depend on the branch filter. An unlinked payment may belong to any branch.
  const unmappedCount = (board.data?.months ?? [])
    .filter((m) => m.ended && m.month >= from.slice(0, 7) && m.month <= to.slice(0, 7))
    .reduce((n, m) => n + (m.unmapped ?? 0), 0);
  const allRows = (d?.rows ?? []).filter((r) => isAdmin || r.branchId);
  const listOptions = isAdmin ? [...permittedBranches, UNASSIGNED] : permittedBranches;
  const listParam = params.get('listBranchIds');
  const listSelected = selectionFromParam(listParam, listOptions.map((b) => ({ value: b.id, label: '' })));
  const rows = allRows.filter(
    (r) => (!unmappedOnly || r.mapping === 'UNMAPPED') && (!listParam || listSelected.includes(r.branchId ?? UNASSIGNED.id)),
  );
  const branchName = (id: string | null) =>
    id === null
      ? '지점 미연결'
      : (branches.find((b) => b.branchId === id)?.branchNameKo ?? branchesQuery.data?.find((b) => b.id === id)?.nameI18n.ko ?? '—');

  const rowKey = (r: SettlementRow, i: number) => r.chargeId ?? `${r.reservationId}-${r.chargedAt}-${i}`;
  const capturedDay = (r: SettlementRow) => toKstDateTime(r.chargedAt).slice(0, 10);
  const refundedDay = (r: SettlementRow) => (r.refundedAt ? toKstDateTime(r.refundedAt).slice(0, 10) : null);
  // Without a known visit date (`reservedDate`), settlementDate is the capture date.
  const visitDay = (r: SettlementRow) => (r.reservedDate ? r.settlementDate : '—');
  // Every payment of a reservation is settled on its visit date, so the period shown holds all of them.
  const paymentCount = (id: string) => allRows.filter((r) => r.reservationId === id).length;
  // Opens the reservation drawer over this page, as the calendar does.
  const reservation = (r: SettlementRow) =>
    r.reservationId ? (
      <>
        <Link
          to={`/reservations/${r.reservationId}`}
          state={{ background: location }}
          className="font-mono font-semibold text-(--select-fg) underline-offset-2 hover:underline"
        >
          {r.reservationCode ?? '예약 보기'}
        </Link>
        {paymentCount(r.reservationId) > 1 && <span className="block text-[11px] text-amber-700">정산 {paymentCount(r.reservationId)}건</span>}
      </>
    ) : (
      '—'
    );
  const refunded = (r: SettlementRow) => (
    <>
      {formatAmount(r.refunded, r.currency)}
      {awaitsRefund(r) && <span className="block text-[11px] text-amber-700">환불 예정</span>}
    </>
  );
  const fee = (r: SettlementRow) => formatAmount(shownFee(r), r.currency);
  const pay = (r: SettlementRow) => (
    <>
      {formatOwed(r.payToBranch, r.currency)}
      {r.branchPaid && r.mapping !== 'EXCLUDED' && <span className="block text-[11px] text-stone-500">지급 완료</span>}
    </>
  );
  /** The state is the button: pressing it opens the dialog that changes it. */
  const linkButton = (r: SettlementRow) =>
    r.chargeId && r.mapping ? (
      <button
        type="button"
        onClick={() => setEditing(r)}
        title="연결 변경"
        data-testid={`settlement-link-${r.chargeId}`}
        className={`inline-flex items-center gap-0.5 rounded-lg py-1.5 pr-1.5 pl-2.5 font-semibold ${
          r.mapping === 'UNMAPPED' ? 'bg-rose-100 text-rose-800 hover:bg-rose-200' : 'bg-(--fill-3) text-stone-800 hover:bg-(--fill-2)'
        }`}
      >
        {MAPPING_LABELS[r.mapping]}
        <ChevronRight aria-hidden className="h-3.5 w-3.5 opacity-60" />
      </button>
    ) : (
      '—'
    );

  /** One line per branch and currency: 결제금액, 환불금액, 수수료 and the two owed amounts. */
  const totals = branches.map((b) => {
    // A confirmed month shows the amounts fixed then; its adjustments may be in a currency without a payment this month.
    const fixed = isMonth ? statements.find((s) => s.branchId === b.branchId)?.amounts : undefined;
    const line = (currency: string, t?: SettlementTotal) => {
      const c = t && totalCells(t);
      const a = fixed?.find((x) => x.currency === currency);
      const plain = (text: string) => ({ text, excluded: 0 });
      const cells = [
        plain(formatAmount(t?.captured ?? 0, currency)),
        plain(formatAmount(t?.refunded ?? 0, currency)),
        c?.fee ?? plain(formatAmount(0, currency)),
        fixed || !c ? plain(formatOwed(a?.payToBranch ?? 0, currency)) : c.payToBranch,
        fixed || !c ? plain(formatOwed(a?.dueFromBranch ?? 0, currency)) : c.dueFromBranch,
      ];
      return { currency, t, cells };
    };
    const extra = (fixed ?? []).filter((x) => !b.totals.some((t) => t.currency === x.currency));
    return { b, lines: [...b.totals.map((t) => line(t.currency, t)), ...extra.map((x) => line(x.currency))] };
  });

  /** 원화: what is fixed by 확정, once every month on screen is confirmed. */
  const krwOf = (branchId: string) => {
    const own = stateOf(branchId).todo.length ? [] : statements.filter((s) => s.branchId === branchId);
    const sum = (key: 'payToBranchKrw' | 'dueFromBranchKrw') => own.reduce((n, s) => n + s[key], 0);
    const text = (v: number) => (v ? formatAmount(v, 'KRW') : '—');
    return { pay: text(sum('payToBranchKrw')), due: text(sum('dueFromBranchKrw')) };
  };

  /** 원화, 상태 and buttons: one cell each per branch, across its currency lines. */
  const statusCells = (branchId: string | null, rowSpan: number) => {
    if (branchId === null)
      return [numCell, numCell, textCell, textCell].map((c, i) => (
        <td key={i} rowSpan={rowSpan} className={c}>—</td>
      ));
    const own = statements.filter((s) => s.branchId === branchId);
    const state = stateOf(branchId);
    const pending = pendingCount(branchId);
    const look = STATUS_STYLE[state.status];
    const label = {
      unconfirmed: '미확정',
      confirmed: '확정',
      paid: '완료',
      none: state.running || (isMonth && open) ? '진행 중' : '정산 없음',
      unmapped: '',
    }[state.status];
    // The buttons follow the state alone, whatever the number of months, and act on all months on screen they apply to.
    const confirmed = own.filter((x) => x.status === 'CONFIRMED');
    const act = (action: StatementAction, label: string, targets: Statement[]) =>
      isAdmin && (
        <button type="button" onClick={() => setActing({ action, statements: targets })} data-testid={`statement-${action}-${branchId}`} className={smallBtn}>
          {label}
        </button>
      );
    const changed = own.reduce((n, x) => n + x.changedCount, 0);
    return (
      <>
        {(['pay', 'due'] as const).map((side) => (
          <td key={side} rowSpan={rowSpan} className={numCell} data-testid={`settlement-krw-${side}-${branchId}`}>
            {krwOf(branchId)[side]}
          </td>
        ))}
        <td rowSpan={rowSpan} className={textCell} data-testid={`settlement-status-${branchId}`}>
          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${look.bg} ${look.text}`}>{label}</span>
          {/* How far a bundle of months is, while they differ. */}
          {state.todo.length > 0 && state.todo.length < state.ended && (
            <span className="block text-[11px] text-stone-500">{state.ended}개월 중 {state.todo.length}개월 미확정</span>
          )}
          {state.status === 'confirmed' && state.paid > 0 && (
            <span className="block text-[11px] text-stone-500">{state.ended}개월 중 {state.paid}개월 완료</span>
          )}
          {state.status === 'paid' && isMonth && own[0]?.paidOn && <span className="block text-[11px] text-stone-500">{own[0].paidOn}</span>}
          {pending > 0 && <span className="block text-[11px] text-amber-700">이전 달 조정 {pending}건</span>}
          {changed > 0 && <span className="block text-[11px] text-amber-700">다음 정산 조정 {changed}건</span>}
        </td>
        <td rowSpan={rowSpan} className="px-[3px] py-1 text-center">
          <span className="inline-flex flex-wrap justify-center gap-1">
            {isAdmin && state.status === 'unconfirmed' && (
              <button
                type="button"
                disabled={unmappedCount > 0}
                aria-describedby={unmappedCount > 0 ? 'settlement-unmapped-block' : undefined}
                onClick={() => setConfirming({ months: state.todo, branchIds: [branchId] })}
                data-testid={`settlement-confirm-${branchId}`}
                className={smallBtn}
              >
                확정
              </button>
            )}
            {(state.status === 'confirmed' || state.status === 'paid') && (
              <button
                type="button"
                disabled={download.isPending}
                onClick={() => download.mutate({ id: branchId, name: own[0]!.branchNameKo })}
                data-testid={`statement-download-${branchId}`}
                className={smallBtn}
              >
                정산서 발급
              </button>
            )}
            {state.status === 'confirmed' && (
              <>
                {act('pay', '완료', confirmed)}
                {act('cancel', '확정 취소', confirmed)}
              </>
            )}
            {state.status === 'paid' && act('unpay', '완료 취소', own)}
          </span>
        </td>
      </>
    );
  };

  const page = isPc ? (
    <section className="space-y-4">
      <MonthBoard period={period} today={today} params={params} isAdmin={isAdmin} />
      <StatsFilterBar
        filters={filters}
        period={
          <SettlementPeriodPicker
            period={period}
            today={today}
            onChange={(p) => {
              const isDefault = p.value === defaultPeriod(today).value;
              setParams({ unit: isDefault ? null : p.unit, period: isDefault ? null : p.value });
            }}
          />
        }
        note={`방문일 기준으로 집계하며, 방문일이 없는 결제는 매입일을 기준으로 합니다.${open ? ' 마감 전 기간이므로 금액이 변동될 수 있습니다.' : ''}`}
      />

      {q.error && (
        <div role="alert" data-testid="settlements-error" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {formatApiError(q.error)}
        </div>
      )}

      {noneSelected ? (
        <div className={`${card} p-8 text-center text-sm text-stone-500`}>선택한 지점이 없습니다.</div>
      ) : q.isLoading ? (
        <div className={card}>
          <Spinner label="정산 내역을 불러오는 중..." />
        </div>
      ) : d ? (
        <div data-stale={q.isPlaceholderData} className="space-y-4">
          <div className={card}>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-stone-900">지점별 합계</h2>
              {isAdmin && todo.length > 0 && (
                <span className="flex flex-wrap items-center justify-end gap-2">
                  {unmappedCount > 0 && (
                    <button
                      type="button"
                      id="settlement-unmapped-block"
                      onClick={() => {
                        setParams({ unmapped: '1', branchIds: null, listBranchIds: null }); // unlinked payments are in no branch
                        listRef.current?.scrollIntoView();
                      }}
                      data-testid="settlement-unmapped-block"
                      className="text-xs font-semibold text-rose-700 underline underline-offset-2"
                    >
                      미연결 {unmappedCount.toLocaleString('en-US')}건을 처리해야 확정할 수 있습니다
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={unmappedCount > 0}
                    onClick={() => setConfirming({ months: todo, ...(branchParam ? { branchIds: branchParam.split(',') } : {}) })}
                    data-testid="settlement-confirm-all"
                    className={`${smallBtn} text-xs`}
                  >
                    {[branchParam && '선택한 지점', isMonth && `${Number(period.value.slice(5))}월`, branchParam ? '확정' : '모두 확정'].filter(Boolean).join(' ')}
                  </button>
                </span>
              )}
            </div>
            <p className="mt-1 mb-3 text-xs text-stone-500">
              수수료는 환불 시 환급된 금액을 제외한 최종 수수료입니다. 지점에 이미 지급한 결제는 지점이 낼 수수료액만 산정하며, 지급 후 고객에게 환불한 금액도 포함됩니다.
            </p>
            <Table
              testId="settlements-totals"
              stickyHead
              head={['지점', '통화', '건수', '결제금액', '환불금액', '수수료', PAY_LABEL, DUE_LABEL, PAY_LABEL, DUE_LABEL, '상태', '관리']}
              centered
              numeric={[2, 3, 4, 5, 6, 7, 8, 9]}
              groups={[['', 3], ['결제 통화', 5], ['원화(KRW)', 2], ['', 2]]}
            >
              {totals.map(({ b, lines }) => (
                <Fragment key={b.branchId}>
                  {lines.length === 0 && settles(b.branchId) && (
                    <tr>
                      <td className={`${textCell} font-medium text-stone-800`}>{branchName(b.branchId)}</td>
                      <td className={textCell}>—</td>
                      <td className={numCell}>0</td>
                      {[0, 1, 2, 3, 4].map((n) => (
                        <td key={n} className={numCell}>—</td>
                      ))}
                      {statusCells(b.branchId, 1)}
                    </tr>
                  )}
                  {lines.map(({ currency, t, cells }, n) => (
                    <tr key={currency}>
                      {n === 0 && (
                        <td rowSpan={lines.length} className={`${textCell} font-medium text-stone-800`}>{branchName(b.branchId)}</td>
                      )}
                      <td className={textCell}>{currency}</td>
                      <td className={numCell}>{(t?.count ?? 0).toLocaleString('en-US')}</td>
                      {cells.map((cell, i) => (
                        <SumCell
                          key={i}
                          cell={cell}
                          note={i === 2 && !!t && t.hqFee > 0 && `지점 부담 아님\n${formatAmount(t.hqFee, currency)} 별도`}
                        />
                      ))}
                      {n === 0 && statusCells(b.branchId, lines.length)}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </Table>
            {download.error && (
              <p role="alert" data-testid="statement-download-error" className="pt-2 text-xs text-rose-700">
                {formatApiError(download.error)}
              </p>
            )}
            {!branches.some((b) => b.totals.length > 0 || settles(b.branchId)) && (
              <p className="py-4 text-center text-xs text-stone-400">기간 내 결제가 없습니다.</p>
            )}
          </div>

          <div ref={listRef} className={card}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-stone-900">건별 내역 ({rows.length.toLocaleString('en-US')}건)</h2>
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-48">
                  <BranchMultiSelect
                    branches={listOptions}
                    selectedIds={listSelected}
                    onChange={(next) => setParams({ listBranchIds: selectionToParam(next, listOptions.length) })}
                    testId="settlements-list-branch"
                  />
                </div>
                {isAdmin && (
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-stone-700">
                    <input
                      type="checkbox"
                      checked={unmappedOnly}
                      onChange={(e) => setParams({ unmapped: e.target.checked ? '1' : null })}
                      data-testid="settlements-unmapped-only"
                      className="h-4 w-4 accent-(--select-fg)"
                    />
                    미연결만 보기
                  </label>
                )}
              </div>
            </div>

            <Table
              testId="settlements-rows"
              centered
              numeric={[6, 7, 8, 10, 11]}
              stickyHead
              head={[
                '방문일',
                '매입일\n환불일',
                '지점',
                '예약번호',
                '사유',
                '통화',
                '결제금액',
                '환불금액',
                '수수료',
                '지점\n부담',
                PAY_LABEL,
                DUE_LABEL,
                ...(isAdmin ? ['결제사', '고객명', '연결 상태'] : []),
              ]}
            >
              {rows.map((r, i) => (
                <tr key={rowKey(r, i)} className={r.mapping === 'UNMAPPED' ? 'bg-rose-50' : undefined}>
                  <td className={`${textCell} font-mono`}>
                    {visitDay(r)}
                  </td>
                  <td className={`${textCell} font-mono`}>
                    {capturedDay(r)}
                    <span className="block text-stone-500">{refundedDay(r) ?? '—'}</span>
                  </td>
                  <td className={`${textCell} font-medium text-stone-800`} title={branchName(r.branchId)}>
                    {r.branchId ? shortBranchName(branchName(r.branchId)) : '—'}
                  </td>
                  <td className={textCell}>{reservation(r)}</td>
                  <td className="whitespace-pre px-[3px] py-2 text-center">{reasonText(r)}</td>
                  <td className={textCell}>{r.currency}</td>
                  <td className={numCell}>{formatAmount(r.captured, r.currency)}</td>
                  <td className={numCell}>{refunded(r)}</td>
                  <td className={numCell}>{fee(r)}</td>
                  <td className={textCell}>{feeBearerText(r)}</td>
                  <td className={numCell}>{pay(r)}</td>
                  <td className={numCell}>{formatOwed(r.dueFromBranch, r.currency)}</td>
                  {isAdmin && (
                    <>
                      <td className={textCell}>{providerName(r.source) ?? '—'}</td>
                      <td className="max-w-20 truncate px-[3px] py-2 text-center" title={r.customerName ?? undefined}>
                        {r.customerName ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-[3px] py-1 text-center">{linkButton(r)}</td>
                    </>
                  )}
                </tr>
              ))}
            </Table>
            {rows.length === 0 && (
              <p className="py-4 text-center text-xs text-stone-400">{allRows.length > 0 ? '조건에 맞는 결제가 없습니다.' : '기간 내 결제가 없습니다.'}</p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  ) : (
    <section data-testid="settlements-pc-only" className={`${card} space-y-2 text-sm`}>
      <h1 className="text-base font-bold text-stone-900">정산</h1>
      <p className="text-stone-600">정산은 PC에서만 볼 수 있습니다. PC로 접속해 주세요.</p>
      <Link to="/reservations" className="inline-flex min-h-11 items-center font-semibold text-(--select-fg) underline underline-offset-2">
        예약 목록으로 가기
      </Link>
    </section>
  );
  return (
    <>
      {page}
      {isAdmin && confirming && <ConfirmSettlementDialog {...confirming} onClose={() => setConfirming(null)} />}
      {isAdmin && acting && <StatementActionDialog {...acting} onClose={() => setActing(null)} />}
      {isAdmin && editing && <SettlementMappingDialog row={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
