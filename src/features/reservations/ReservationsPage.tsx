import { Plus, RefreshCw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatApiError } from '../../api/client';
import {
  useAdminReservations,
  useBranches,
  type AdminMe,
  type ListReservationsQuery,
} from '../../api/queries';
import { STATUS_BADGE_CLASSES, STATUS_LABELS } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { CreateReservationModal } from './CreateReservationModal';
import { ReservationDrawer } from './ReservationDrawer';

export function ReservationsPage({ me }: { me: AdminMe }) {
  const can = useCan(me);
  const branchesQuery = useBranches();

  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );

  const queryParams = useMemo<ListReservationsQuery>(
    () => ({
      ...(branchId ? { branchId } : {}),
      ...(status ? { status } : {}),
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(unreadOnly ? { unreadOnly: 'true' } : {}),
      page,
      pageSize: 50,
    }),
    [branchId, status, dateFrom, dateTo, search, unreadOnly, page],
  );

  const listQuery = useAdminReservations(queryParams);
  const rows = listQuery.data?.data ?? [];
  const meta = listQuery.data?.meta;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">예약 목록</h1>
          <p className="text-xs text-stone-500">
            총 {meta?.total ?? 0}건의 예약이 조회되었습니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void listQuery.refetch()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            새로고침
          </button>
          {can.canCreateReservation && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              data-testid="open-create-btn"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#8B2635] px-4 text-xs font-semibold text-white hover:bg-[#711E2A]"
            >
              <Plus className="h-4 w-4" />
              수동 예약
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#E7E2DA] bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="예약번호 · 고객명 · 이메일 · 연락처 검색"
            data-testid="search-input"
            className="h-10 w-full rounded-xl border border-stone-200 pr-3 pl-9 text-xs outline-none focus:border-[#8B2635]"
          />
        </div>

        <select
          value={branchId}
          onChange={(e) => {
            setBranchId(e.target.value);
            setPage(1);
          }}
          aria-label="지점 필터"
          className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs outline-none focus:border-[#8B2635]"
        >
          <option value="">전체 권한 지점</option>
          {permittedBranches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.nameI18n.ko}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="상태 필터"
          className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs outline-none focus:border-[#8B2635]"
        >
          <option value="">전체 상태</option>
          <option value="CONFIRMED">확정</option>
          <option value="PENDING_PAYMENT">결제 대기</option>
          <option value="NO_SHOW">노쇼</option>
          <option value="CANCELLED">취소</option>
          <option value="EXPIRED">만료</option>
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="시작 날짜"
            className="h-10 w-full rounded-xl border border-stone-200 px-2 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="종료 날짜"
            className="h-10 w-full rounded-xl border border-stone-200 px-2 text-xs"
          />
        </div>

        <label className="flex h-10 items-center justify-center gap-2 rounded-xl border border-stone-200 px-3 text-xs font-medium text-stone-700">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => {
              setUnreadOnly(e.target.checked);
              setPage(1);
            }}
            data-testid="unread-only-checkbox"
          />
          안 읽은 예약만
        </label>
      </div>

      {listQuery.error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {formatApiError(listQuery.error)}
        </div>
      )}

      {/* Desktop table */}
      <div className="hidden overflow-hidden rounded-2xl border border-[#E7E2DA] bg-white md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-stone-200 bg-stone-50 text-stone-500">
            <tr>
              <th className="px-4 py-3 font-semibold">예약번호</th>
              <th className="px-4 py-3 font-semibold">지점</th>
              <th className="px-4 py-3 font-semibold">방문 일시 (KST)</th>
              <th className="px-4 py-3 font-semibold">인원</th>
              <th className="px-4 py-3 font-semibold">고객명</th>
              <th className="px-4 py-3 font-semibold">연락처 / 이메일</th>
              <th className="px-4 py-3 font-semibold">상태</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {listQuery.isLoading ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-stone-400">
                  불러오는 중...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-stone-400">
                  조건에 맞는 예약이 없습니다.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  data-testid={`res-row-${r.reservationCode}`}
                  className={`cursor-pointer transition hover:bg-stone-50 ${
                    !r.isRead ? 'bg-amber-50/35' : ''
                  }`}
                >
                  <td className="px-4 py-3 font-mono font-semibold text-stone-900">
                    <span className="inline-flex items-center gap-1.5">
                      {!r.isRead && (
                        <span
                          className="inline-block h-2 w-2 rounded-full bg-[#8B2635]"
                          aria-label="안 읽음"
                        />
                      )}
                      {r.reservationCode}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stone-700">{r.branchNameKo}</td>
                  <td className="px-4 py-3 font-mono text-stone-800">
                    {r.reservedDate} {r.slotTime}
                  </td>
                  <td className="px-4 py-3 font-semibold text-stone-900">{r.pax}명</td>
                  <td className="px-4 py-3 font-medium text-stone-900">{r.guestName}</td>
                  <td className="px-4 py-3 text-stone-600">
                    <div>{r.guestPhone}</div>
                    <div className="text-[11px] text-stone-400">{r.guestEmail}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE_CLASSES[r.status] ?? ''
                      }`}
                    >
                      {STATUS_LABELS[r.status] ?? r.status}
                    </span>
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
            <div className="mt-1.5 text-sm font-bold text-stone-900">
              {r.guestName} · {r.pax}명
            </div>
            <div className="mt-1 text-xs text-stone-600">
              {r.branchNameKo} · {r.reservedDate} {r.slotTime}
            </div>
          </button>
        ))}
      </div>

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            이전
          </button>
          <span className="text-stone-600">
            {meta.page} / {meta.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= meta.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            다음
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
