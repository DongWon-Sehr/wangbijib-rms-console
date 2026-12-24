import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { DetailDialog } from '../../components/ui/DetailDialog';
import { Select } from '../../components/ui/Select';
import { API_BASE_URL } from '../../config/env';
import { addDaysYmd, getTodayKst, toKstDateTime } from '../../utils/kst';
import { changeEntries, formatValue } from './changes';
import { Spinner } from '../../components/ui/Spinner';
import { DateInput } from '../../components/ui/DateInput';

interface ActivityLogRow {
  id: string;
  createdAt: string;
  actorType: string;
  actorEmail: string | null;
  actorName: string | null;
  ip?: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  targetSummary: string | null;
  changesJson?: Record<string, unknown> | null;
  details: string | null;
  status: string;
}

const ACTOR_TYPES = ['ADMIN', 'GUEST', 'SYSTEM', 'WEBHOOK'];
const TARGET_TYPES = [
  'RESERVATION',
  'PAYMENT',
  'BRANCH',
  'SLOT_DEFAULT',
  'SLOT_OVERRIDE',
  'HOLIDAY',
  'MAIL_TEMPLATE',
  'ADMIN_USER',
  'EMAIL',
  'TELEGRAM',
  'SYSTEM_BATCH',
];
const pick = (v: string | null, allowed: string[]) => (v && allowed.includes(v) ? v : '');
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function ActivityLogsPage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  // URL is the single source of truth for filters (console-spec 5.3); only API-supported params.
  const actorType = pick(params.get('actorType'), ACTOR_TYPES);
  const targetType = pick(params.get('targetType'), TARGET_TYPES);
  const status = pick(params.get('status'), ['SUCCESS', 'FAILURE']);
  const action = params.get('action') ?? '';
  const search = params.get('search') ?? '';
  // console-spec 4.5: default period is the last 7 days (KST); `period=all` drops the date filter.
  const allPeriod = params.get('period') === 'all';
  const today = getTodayKst();
  const dateFrom = allPeriod ? '' : YMD.test(params.get('dateFrom') ?? '') ? params.get('dateFrom')! : addDaysYmd(today, -6);
  const dateTo = allPeriod ? '' : YMD.test(params.get('dateTo') ?? '') ? params.get('dateTo')! : today;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [actionInput, setActionInput] = useState(action);
  const [searchInput, setSearchInput] = useState(search);
  const filters = { actorType, targetType, status, action, search, dateFrom, dateTo };
  const [selected, setSelected] = useState<ActivityLogRow | null>(null);

  function setFilter(next: Record<string, string>) {
    // Functional update: router state commits in a transition, so `params` can lag the URL right after a change.
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(next)) {
        if (v) p.set(k, v);
        else p.delete(k);
      }
      if (!('page' in next)) p.delete('page');
      return p;
    });
  }

  const q = useQuery({
    queryKey: ['admin', 'activity-logs', filters, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const qs = new URLSearchParams({ page: String(page), pageSize: '50' });
      for (const [k, v] of Object.entries(filters)) if (v) qs.set(k, v);
      const res = await fetch(`${API_BASE_URL}/admin/activity-logs?${qs.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('감사 로그 조회에 실패했습니다.');
      return (await res.json()) as {
        data: ActivityLogRow[];
        meta: { page: number; total: number; totalPages: number };
      };
    },
  });

  const reservationLink = (row: ActivityLogRow) =>
    row.targetType === 'RESERVATION' && row.targetId ? `/reservations/${row.targetId}` : null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--separator) bg-white p-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-stone-500" />
          <h1 className="text-base font-bold text-stone-900">시스템 감사 로그</h1>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <Select
            value={actorType}
            onChange={(v) => setFilter({ actorType: v })}
            aria-label="수행 주체"
            data-testid="logs-actor-filter"
            options={[{ value: '', label: '전체 주체' }, ...ACTOR_TYPES.map((t) => ({ value: t, label: t }))]}
            className="h-9 w-32 rounded-lg border-stone-200 bg-white px-2.5"
          />
          <Select
            value={targetType}
            onChange={(v) => setFilter({ targetType: v })}
            aria-label="대상 유형"
            data-testid="logs-target-filter"
            options={[{ value: '', label: '전체 대상' }, ...TARGET_TYPES.map((t) => ({ value: t, label: t }))]}
            className="h-9 w-40 rounded-lg border-stone-200 bg-white px-2.5"
          />
          <Select
            value={status}
            onChange={(v) => setFilter({ status: v })}
            aria-label="결과"
            data-testid="logs-status-filter"
            options={[
              { value: '', label: '전체 결과' },
              { value: 'SUCCESS', label: 'SUCCESS' },
              { value: 'FAILURE', label: 'FAILURE' },
            ]}
            className="h-9 w-28 rounded-lg border-stone-200 bg-white px-2.5"
          />
          <div className="flex h-9 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2">
            <DateInput
              value={dateFrom}
              onChange={(e) => setFilter({ dateFrom: e.target.value, dateTo, period: '' })}
              aria-label="시작 날짜"
              data-testid="logs-date-from"
              className="h-8 bg-transparent outline-none"
            />
            ~
            <DateInput
              value={dateTo}
              onChange={(e) => setFilter({ dateFrom, dateTo: e.target.value, period: '' })}
              aria-label="종료 날짜"
              data-testid="logs-date-to"
              className="h-8 bg-transparent outline-none"
            />
            <button
              type="button"
              onClick={() => setFilter({ dateFrom: '', dateTo: '', period: allPeriod ? '' : 'all' })}
              data-testid="logs-period-toggle"
              className="relative after:absolute after:-inset-x-1 after:-inset-y-3 ml-1 font-semibold whitespace-nowrap text-stone-700 hover:underline"
            >
              {allPeriod ? '최근 7일' : '전체 기간'}
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFilter({ action: actionInput.trim().toUpperCase(), search: searchInput.trim() });
            }}
            className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
          >
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="담당자·대상·상세 검색 + Enter"
              aria-label="검색어"
              data-testid="logs-search-filter"
              className="h-9 w-52 rounded-lg border border-stone-200 px-2.5 max-sm:w-full"
            />
            <span className="relative max-sm:w-full">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={actionInput}
              onChange={(e) => setActionInput(e.target.value)}
              placeholder="작업 코드 (예: RESERVATION_UPDATE) + Enter"
              aria-label="작업 코드"
              data-testid="logs-action-filter"
              className="h-9 w-64 rounded-lg border border-stone-200 pr-2 pl-8 font-mono max-sm:w-full"
            />
            </span>
            <button type="submit" className="sr-only">
              검색
            </button>
          </form>
          <button
            type="button"
            onClick={() => void q.refetch()}
            title="새로고침"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {q.error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {q.error.message}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-(--separator) bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-stone-200 bg-stone-50/70 text-[11px] font-semibold text-stone-500">
            <tr>
              <th className="px-3 py-3">시각</th>
              <th className="px-3 py-3">주체</th>
              <th className="px-3 py-3">작업</th>
              <th className="px-3 py-3">대상</th>
              <th className="px-3 py-3">상세</th>
              <th className="px-3 py-3">결과</th>
            </tr>
          </thead>
          <tbody data-stale={q.isPlaceholderData} className="divide-y divide-stone-100">
            {q.isLoading ? (
              <tr>
                <td colSpan={6}>
                  <Spinner className="py-8" />
                </td>
              </tr>
            ) : !q.data?.data.length ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-stone-500">
                  기록된 로그가 없습니다.
                </td>
              </tr>
            ) : (
              q.data.data.map((row) => {
                const link = reservationLink(row);
                return (
                  <tr
                    key={row.id}
                    onClick={() => setSelected(row)}
                    data-testid={`log-row-${row.id}`}
                    className="cursor-pointer hover:bg-stone-50"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-stone-500">
                      {toKstDateTime(row.createdAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold text-stone-800">{row.actorType}</span>
                      {(row.actorName || row.actorEmail) && (
                        <div className="text-[11px] text-stone-500">{row.actorName ?? row.actorEmail}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-stone-800">{row.action}</td>
                    <td className="px-3 py-2.5 text-stone-700">
                      {link ? (
                        <Link
                          to={link}
                          state={{ background: location }}
                          onClick={(e) => e.stopPropagation()}
                          data-testid={`log-target-link-${row.id}`}
                          className="font-semibold text-stone-700 underline"
                        >
                          {row.targetSummary ?? row.targetId}
                        </Link>
                      ) : (
                        (row.targetSummary ?? row.targetId ?? row.targetType)
                      )}
                    </td>
                    <td className="max-w-[240px] px-3 py-2.5 text-stone-500">
                      {/* preview only; the full text is in the detail dialog */}
                      <span className="line-clamp-2 break-words">{row.details || '-'}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          row.status === 'SUCCESS' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {q.data && q.data.meta.totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setFilter({ page: String(page - 1) })}
            aria-label="이전 페이지"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-mono font-semibold">
            {page} / {q.data.meta.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= q.data.meta.totalPages}
            onClick={() => setFilter({ page: String(page + 1) })}
            aria-label="다음 페이지"
            data-testid="logs-next-page"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {selected && <LogDetail row={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}

function LogDetail({ row, onClose }: { row: ActivityLogRow; onClose: () => void }) {
  const location = useLocation();
  const changes = changeEntries(row.changesJson);
  const link = row.targetType === 'RESERVATION' && row.targetId ? `/reservations/${row.targetId}` : null;

  return (
    <DetailDialog
      title={`감사 로그 상세 · ${row.action}`}
      testId="log-detail"
      raw={row}
      onClose={onClose}
      rows={[
        { label: '발생 일시', value: toKstDateTime(row.createdAt) },
        { label: '주체', value: row.actorType },
        { label: '담당자', value: [row.actorName, row.actorEmail].filter(Boolean).join(' · ') || '-' },
        { label: 'IP', value: row.ip ?? '-' },
        { label: '작업', value: <span className="font-mono">{row.action}</span> },
        {
          label: '대상',
          value: (
            <>
              <span className="font-mono">{row.targetType}</span> {row.targetId ?? ''}
              {link && (
                <Link
                  to={link}
                  state={{ background: location }}
                  onClick={onClose}
                  data-testid="log-detail-reservation-link"
                  className="ml-2 font-semibold text-stone-700 underline"
                >
                  예약 상세 열기
                </Link>
              )}
            </>
          ),
        },
        { label: '대상 요약', value: row.targetSummary ?? '-' },
        { label: '결과', value: row.status },
        { label: '상세', value: <span data-testid="log-detail-details">{row.details || '-'}</span> },
        {
          label: '변경 내용',
          value:
            changes.length === 0 ? (
              '변경 필드 없음'
            ) : (
              <table className="w-full table-fixed border border-stone-200 text-left" data-testid="log-detail-changes">
                <thead className="bg-stone-50 text-stone-500">
                  <tr>
                    <th className="w-1/4 px-2 py-1">구분</th>
                    <th className="px-2 py-1">변경 전</th>
                    <th className="px-2 py-1">변경 후</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 align-top">
                  {changes.map((c) => (
                    <tr key={c.field}>
                      <td className="px-2 py-1 font-mono font-semibold break-words">{c.field}</td>
                      <td className="px-2 py-1 whitespace-pre-wrap break-words text-rose-700">{formatValue(c.before)}</td>
                      <td className="px-2 py-1 whitespace-pre-wrap break-words text-emerald-700">{formatValue(c.after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ),
        },
      ]}
    />
  );
}
