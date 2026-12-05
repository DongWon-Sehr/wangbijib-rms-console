import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatApiError } from '../../api/client';
import {
  useAdminReservations,
  useBranches,
  type AdminMe,
  type ListReservationsQuery,
} from '../../api/queries';
import { BranchMultiSelect } from '../../components/ui/BranchMultiSelect';
import { addDaysYmd, getTodayKst, STATUS_BADGE_CLASSES, STATUS_LABELS } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { CreateReservationModal } from './CreateReservationModal';
import { ReservationDrawer } from './ReservationDrawer';

const DEPOSIT_LABELS: Record<string, string> = {
  NA: 'N/A',
  PENDING: '결제 대기',
  AUTHORIZED: '가승인',
  CAPTURED: '매입',
  VOIDED: '해제',
  EXPIRED: '만료',
  PARTIALLY_REFUNDED: '부분환불',
  REFUNDED: '환불',
  CAPTURE_DECLINED: '매입거절',
  TRANSFERRED: '이전됨',
};

export function ReservationsPage({ me }: { me: AdminMe }) {
  const can = useCan(me);
  const branchesQuery = useBranches();

  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [dateType, setDateType] = useState<'reserved' | 'created'>('reserved');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [status, setStatus] = useState('');
  const [depositStatus, setDepositStatus] = useState('');
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [bouncedOnly, setBouncedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'reservedAt' | 'createdAt'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );

  const queryParams = useMemo<ListReservationsQuery>(
    () => ({
      ...(selectedBranchIds.length > 0 ? { branchIds: selectedBranchIds.join(',') } : {}),
      dateType,
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
      ...(status ? { status } : {}),
      ...(depositStatus ? { depositStatus } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(unreadOnly ? { unreadOnly: 'true' } : {}),
      ...(duplicatesOnly ? { duplicatesOnly: 'true' } : {}),
      ...(bouncedOnly ? { emailBounceStatus: 'BOUNCED' as const } : {}),
      sortBy,
      sortOrder,
      page,
      pageSize: 50,
    }),
    [
      selectedBranchIds,
      dateType,
      dateFrom,
      dateTo,
      status,
      depositStatus,
      search,
      unreadOnly,
      duplicatesOnly,
      bouncedOnly,
      sortBy,
      sortOrder,
      page,
    ],
  );

  const listQuery = useAdminReservations(queryParams);
  const rows = listQuery.data?.data ?? [];
  const meta = listQuery.data?.meta;

  function toggleSort(col: 'reservedAt' | 'createdAt') {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(1);
  }

  function applyDatePreset(preset: 'today' | 'week' | 'all') {
    const today = getTodayKst();
    if (preset === 'today') {
      setDateFrom(today);
      setDateTo(today);
    } else if (preset === 'week') {
      setDateFrom(today);
      setDateTo(addDaysYmd(today, 6));
    } else {
      setDateFrom('');
      setDateTo('');
    }
    setPage(1);
  }

  function handleCopyEmail(e: React.MouseEvent, id: string, email: string) {
    e.stopPropagation();
    void navigator.clipboard.writeText(email);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
  }

  return (
    <section className="space-y-4">
      {/* Legacy-inspired crisp filter toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 shadow-2xs">
        {/* Search */}
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="고객명, 이메일, 메모, 예약ID 검색..."
            data-testid="search-input"
            className="h-10 w-full rounded-xl border border-stone-200 pr-3 pl-9 text-xs outline-none focus:border-[#8B2635]"
          />
        </div>

        {/* Combined Date Type + Date Range + Quick Presets */}
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-stone-200 bg-white px-2 py-1">
          <select
            value={dateType}
            onChange={(e) => {
              setDateType(e.target.value as 'reserved' | 'created');
              setPage(1);
            }}
            aria-label="날짜 기준"
            className="h-8 bg-transparent pr-1 text-xs font-semibold text-stone-700 outline-none"
          >
            <option value="reserved">방문일</option>
            <option value="created">예약요청일</option>
          </select>
          <span className="h-4 w-px bg-stone-200" aria-hidden="true" />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="시작 날짜"
            className="h-8 bg-transparent px-1 text-xs text-stone-800 outline-none"
          />
          <span className="text-xs text-stone-400">~</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="종료 날짜"
            className="h-8 bg-transparent px-1 text-xs text-stone-800 outline-none"
          />
          <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
          <button
            type="button"
            onClick={() => applyDatePreset('today')}
            className="rounded-md px-1.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
          >
            오늘
          </button>
          <button
            type="button"
            onClick={() => applyDatePreset('week')}
            className="rounded-md px-1.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
          >
            7일
          </button>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => applyDatePreset('all')}
              className="rounded-md px-1.5 py-1 text-[11px] font-semibold text-[#8B2635] hover:bg-stone-100"
            >
              전체
            </button>
          )}
        </div>

        {/* Status */}
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="상태 필터"
          className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 outline-none focus:border-[#8B2635]"
        >
          <option value="">전체 상태</option>
          <option value="CONFIRMED">확정</option>
          <option value="PENDING_PAYMENT">결제 대기</option>
          <option value="NO_SHOW">노쇼</option>
          <option value="CANCELLED">취소</option>
          <option value="EXPIRED">만료</option>
        </select>

        {/* Deposit Status */}
        <select
          value={depositStatus}
          onChange={(e) => {
            setDepositStatus(e.target.value);
            setPage(1);
          }}
          aria-label="예약금 필터"
          className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 outline-none focus:border-[#8B2635]"
        >
          <option value="">예약금 전체</option>
          <option value="NA">N/A (8인 이하)</option>
          <option value="AUTHORIZED">가승인</option>
          <option value="CAPTURED">매입</option>
          <option value="VOIDED">해제</option>
          <option value="REFUNDED">환불</option>
        </select>

        {/* Branch Multi-Select */}
        <div className="w-full sm:w-44">
          <BranchMultiSelect
            branches={permittedBranches}
            selectedIds={selectedBranchIds}
            onChange={(next) => {
              setSelectedBranchIds(next);
              setPage(1);
            }}
          />
        </div>

        {/* Duplicate suspect filter chip */}
        <button
          type="button"
          onClick={() => {
            setDuplicatesOnly((v) => !v);
            setPage(1);
          }}
          data-testid="duplicates-only-btn"
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
            duplicatesOnly
              ? 'border-purple-400 bg-purple-100 text-purple-900'
              : 'border-purple-200 bg-purple-50/70 text-purple-700 hover:bg-purple-100/70'
          }`}
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          중복 의심 ({meta?.duplicateCount ?? 0})
        </button>

        {/* Bounced email filter chip */}
        <button
          type="button"
          onClick={() => {
            setBouncedOnly((v) => !v);
            setPage(1);
          }}
          data-testid="bounced-only-btn"
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
            bouncedOnly
              ? 'border-rose-400 bg-rose-100 text-rose-900'
              : 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/70'
          }`}
        >
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          이메일 오류 ({meta?.bouncedCount ?? 0})
        </button>

        {/* Unread filter chip */}
        <label
          className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
            unreadOnly
              ? 'border-[#8B2635] bg-[#8B2635]/10 text-[#8B2635]'
              : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
          }`}
        >
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => {
              setUnreadOnly(e.target.checked);
              setPage(1);
            }}
            data-testid="unread-only-checkbox"
            className="h-3.5 w-3.5 accent-[#8B2635]"
          />
          안 읽음
        </label>

        {/* Right actions: count + refresh + manual create */}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs font-bold text-stone-700">
            총 <span className="text-[#8B2635]">{meta?.total ?? 0}</span> 건
          </span>
          <button
            type="button"
            onClick={() => void listQuery.refetch()}
            title="새로고침"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          {can.canCreateReservation && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              data-testid="open-create-btn"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#8B2635] px-3.5 text-xs font-bold text-white hover:bg-[#731F2B]"
            >
              <Plus className="h-4 w-4" />
              수동 예약
            </button>
          )}
        </div>
      </div>

      {listQuery.error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {formatApiError(listQuery.error)}
        </div>
      )}

      {/* Desktop table (legacy column order including inline memo columns) */}
      <div className="hidden overflow-x-auto rounded-2xl border border-[#E7E2DA] bg-white shadow-2xs md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-stone-200 bg-stone-50/80 text-stone-500">
            <tr>
              <th className="w-12 px-3 py-3 text-center font-semibold">NO.</th>
              <th className="px-3 py-3 font-semibold">
                <button
                  type="button"
                  onClick={() => toggleSort('reservedAt')}
                  className="inline-flex items-center gap-1 hover:text-stone-900"
                >
                  방문 일시 {sortBy === 'reservedAt' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
                </button>
              </th>
              <th className="px-3 py-3 font-semibold">지점</th>
              <th className="px-3 py-3 font-semibold">고객명</th>
              <th className="px-3 py-3 font-semibold">이메일</th>
              <th className="px-3 py-3 text-center font-semibold">인원</th>
              <th className="px-3 py-3 font-semibold">상태</th>
              <th className="px-3 py-3 font-semibold">예약금</th>
              <th className="px-3 py-3 font-semibold">고객 메모</th>
              <th className="px-3 py-3 font-semibold">관리자 메모</th>
              <th className="px-3 py-3 font-semibold">비공개 메모</th>
              <th className="px-3 py-3 font-semibold">
                <button
                  type="button"
                  onClick={() => toggleSort('createdAt')}
                  className="inline-flex items-center gap-1 hover:text-stone-900"
                >
                  예약요청일 {sortBy === 'createdAt' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {listQuery.isLoading ? (
              <tr>
                <td colSpan={12} className="py-12 text-center text-stone-400">
                  불러오는 중...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-12 text-center text-stone-400">
                  조건에 맞는 예약이 없습니다.
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => (
                <tr
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  data-testid={`res-row-${r.reservationCode}`}
                  className={`cursor-pointer transition hover:bg-stone-50 ${
                    !r.isRead ? 'bg-amber-50/35' : ''
                  }`}
                >
                  <td className="px-3 py-3.5 text-center font-mono text-stone-500">
                    <span className="inline-flex items-center gap-1">
                      {!r.isRead && (
                        <span
                          className="inline-block h-1.5 w-1.5 rounded-full bg-[#8B2635]"
                          aria-label="안 읽음"
                        />
                      )}
                      {(page - 1) * 50 + idx + 1}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    <div className="font-mono font-bold text-stone-900">{r.reservedDate}</div>
                    <div className="font-mono text-[11px] text-stone-500">{r.slotTime}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-stone-700">{r.branchNameKo}</td>
                  <td className="px-3 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <span className="max-w-[130px] truncate font-bold text-stone-900" title={r.guestName}>
                        {r.guestName}
                      </span>
                      {r.isDuplicateSuspect && (
                        <span className="shrink-0 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                          중복
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-stone-400">{r.reservationCode}</div>
                  </td>
                  <td className="px-3 py-3.5 text-stone-600">
                    <span className="inline-flex items-center gap-1">
                      <span className="max-w-[155px] truncate" title={r.guestEmail}>
                        {r.guestEmail}
                      </span>
                      {r.emailBounceStatus === 'BOUNCED' && (
                        <span className="shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          반송
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => handleCopyEmail(e, r.id, r.guestEmail)}
                        title="이메일 복사"
                        className="rounded p-0.5 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
                      >
                        {copiedId === r.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-center font-bold text-stone-900">{r.pax}</td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    <span
                      className={`inline-block rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                        STATUS_BADGE_CLASSES[r.status] ?? ''
                      }`}
                    >
                      {STATUS_LABELS[r.status] ?? r.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    <span className="inline-block rounded-lg border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-semibold text-stone-600">
                      {DEPOSIT_LABELS[r.depositStatus] ?? r.depositStatus}
                    </span>
                  </td>
                  <td className="max-w-[140px] truncate px-3 py-3.5 text-stone-600" title={r.notes ?? ''}>
                    {r.notes || '-'}
                  </td>
                  <td
                    className="max-w-[140px] truncate px-3 py-3.5 text-stone-600"
                    title={r.internalNotes ?? ''}
                  >
                    {r.internalNotes || '-'}
                  </td>
                  <td
                    className="max-w-[130px] truncate px-3 py-3.5 text-stone-500"
                    title={r.privateNotes ?? ''}
                  >
                    {r.privateNotes || '-'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 font-mono text-[11px] text-stone-500">
                    {r.createdAt.slice(0, 10)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile card list */}
      <div className="space-y-2.5 md:hidden">
        {rows.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setSelectedId(r.id)}
            data-testid={`res-card-${r.reservationCode}`}
            className={`block w-full rounded-2xl border border-[#E7E2DA] bg-white p-4 text-left ${
              !r.isRead ? 'ring-1 ring-[#8B2635]/40' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-stone-900">{r.reservationCode}</span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  STATUS_BADGE_CLASSES[r.status] ?? ''
                }`}
              >
                {STATUS_LABELS[r.status] ?? r.status}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-stone-900">
              <span>
                {r.guestName} · {r.pax}명
              </span>
              {r.isDuplicateSuspect && (
                <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                  중복
                </span>
              )}
            </div>
            <div className="mt-1 text-xs text-stone-600">
              {r.branchNameKo} · {r.reservedDate} {r.slotTime}
            </div>
            {(r.notes || r.internalNotes) && (
              <div className="mt-1.5 truncate text-[11px] text-stone-500">
                {r.internalNotes || r.notes}
              </div>
            )}
          </button>
        ))}
      </div>

      {/* Centered pagination pill */}
      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-1 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="rounded-full border border-stone-200 bg-white px-4 py-1.5 font-mono font-bold text-stone-800">
            {meta.page} / {meta.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= meta.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <ReservationDrawer
        reservationId={selectedId}
        me={me}
        branches={permittedBranches}
        onClose={() => setSelectedId(null)}
        onSelectReservation={(id) => setSelectedId(id)}
      />

      <CreateReservationModal
        open={createOpen}
        branches={permittedBranches}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => setSelectedId(id)}
      />
    </section>
  );
}
