import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { formatApiError } from '../../api/client';
import {
  useAdminReservations,
  useBouncedEmails,
  useBranches,
  useDuplicateGroups,
  useMarkAllReservationsRead,
  type AdminMe,
  type ListReservationsQuery,
} from '../../api/queries';
import {
  BranchMultiSelect,
  MultiSelect,
  NONE_SELECTED,
  selectionFromParam,
  selectionToParam,
} from '../../components/ui/BranchMultiSelect';
import { Select } from '../../components/ui/Select';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { TransferRequestBadge } from '../../components/ui/TransferRequestBadge';
import { addDaysYmd, getTodayKst, STATUS_LABELS, toKstDateTime } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { highlightProps, useRowHighlights } from '../notifications/rowHighlight';
import { CreateReservationModal } from './CreateReservationModal';
import { DuplicateGroups } from './DuplicateGroups';
import { DEPOSIT_FILTER_OPTIONS, depositLabel } from './deposit';
import { Spinner } from '../../components/ui/Spinner';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { copyText } from '../../utils/clipboard';

/** Per-admin unread marker, styled like the legacy admin's `N` badge (solid red, pulsing). */
function NewBadge() {
  return (
    <span
      role="img"
      aria-label="읽지 않은 예약"
      title="읽지 않은 예약"
      data-testid="new-badge"
      className="shrink-0 rounded bg-red-500 px-1.5 py-0.5 font-sans text-[10px] leading-none font-bold text-white animate-pulse"
    >
      NEW
    </span>
  );
}


const STATUS_FILTER_OPTIONS = ['CONFIRMED', 'VISITED', 'NO_SHOW', 'CANCELLED'].map((s) => ({ value: s, label: STATUS_LABELS[s]! }));
const DEPOSIT_OPTIONS = DEPOSIT_FILTER_OPTIONS.map(([value, label]) => ({ value, label }));
/** URL holds a comma list of API values; an option (which may group several values) is selected when all its values are present. */
const selectedOf = (options: { value: string }[], param: string) => {
  const set = new Set(param.split(',').filter(Boolean));
  return options.filter((o) => o.value.split(',').every((v) => set.has(v))).map((o) => o.value);
};

// Work-view presets also pick the date basis and sort (KST dates).
// 오늘 방문 covers the whole day (visits already past included) sorted by time, so staff see the full day's book.
const viewPresetsFor = (today: string) =>
  ({
    new: { label: '신규 예약', title: '어제·오늘 들어온 예약', dateType: 'created', dateFrom: addDaysYmd(today, -1), dateTo: today, sortBy: 'createdAt', sortOrder: 'desc' },
    visitToday: { label: '오늘 방문', title: '오늘 방문 예정 예약', dateType: 'reserved', dateFrom: today, dateTo: today, sortBy: 'reservedAt', sortOrder: 'asc' },
    visitTomorrow: { label: '내일 방문', title: '내일 방문 예정 예약', dateType: 'reserved', dateFrom: addDaysYmd(today, 1), dateTo: addDaysYmd(today, 1), sortBy: 'reservedAt', sortOrder: 'asc' },
  }) as const;
type ViewPreset = keyof ReturnType<typeof viewPresetsFor>;

const presetButtonClass = (active: boolean) =>
  // Segmented-control thumb (HIG Segmented controls): the selected preset is a raised white pill on the fill track.
  `rounded-full px-2 py-1 text-[11px] font-semibold ${active ? 'bg-white text-black shadow-[0_0_0_0.5px_rgb(0_0_0/0.04),0_3px_8px_rgb(0_0_0/0.12)]' : 'text-stone-700 hover:bg-(--fill-4)'}`;

export function ReservationsPage({ me }: { me: AdminMe }) {
  const can = useCan(me);
  const branchesQuery = useBranches();

  // URL search params are the single source of truth (console-spec 3.2): API query names, replace-navigation.
  const [params, setSearchParams] = useSearchParams();
  const branchParam = params.get('branchIds') ?? '';
  const dateType = params.get('dateType') === 'created' ? 'created' : 'reserved';
  const dateFrom = params.get('dateFrom') ?? '';
  const dateTo = params.get('dateTo') ?? '';
  const status = params.get('status') ?? '';
  const depositStatus = params.get('depositStatus') ?? '';
  const search = params.get('search') ?? '';
  const unreadOnly = params.get('unreadOnly') === 'true';
  const duplicatesOnly = params.get('duplicatesOnly') === 'true';
  // Duplicates open as groups (legacy view); dupView=list keeps the flat table.
  const groupView = duplicatesOnly && params.get('dupView') !== 'list';
  const bouncedOnly = params.get('emailBounceStatus') === 'BOUNCED';
  const transferRequested = params.get('transferRequested') === 'true';
  const issueOnly = bouncedOnly;
  const includePast = params.get('includePast') === 'true';
  const sortBy = (params.get('sortBy') as 'reservedAt' | 'createdAt' | null) ?? 'createdAt';
  const sortOrder = params.get('sortOrder') === 'asc' ? 'asc' : 'desc';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = [100, 200].includes(Number(params.get('pageSize'))) ? Number(params.get('pageSize')) : 50;

  /** Patch params (empty/false removes the key); filter changes reset to page 1. */
  function setParams(patch: Record<string, string | number | boolean | null>, resetPage = true) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null || v === '' || v === false) next.delete(k);
          else next.set(k, String(v));
        }
        if (resetPage && !('page' in patch)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  }
  const setPage = (p: number) => setParams({ page: p > 1 ? p : null }, false);

  // Entering the page with no filters: request date, yesterday ~ today (KST). Also when the page stays mounted and
  // a link drops the query (GNB 예약 목록, bell items): the list query is held while the URL is empty.
  const emptyParams = params.toString() === '';
  useEffect(() => {
    if (!emptyParams) return;
    const today = getTodayKst();
    setParams({ dateType: 'created', dateFrom: addDaysYmd(today, -1), dateTo: today });
  }, [emptyParams]);

  // Search input is local and debounced 300ms into the URL.
  const [searchInput, setSearchInput] = useState(search);
  useEffect(() => setSearchInput(search), [search]);
  useEffect(() => {
    if (searchInput === search) return;
    const t = setTimeout(() => setParams({ search: searchInput }), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const navigate = useNavigate();
  const location = useLocation();
  // Keep the list query string so closing the drawer restores the same filters.
  const openReservation = (id: string) => navigate({ pathname: `/reservations/${id}`, search: location.search });
  const [createOpen, setCreateOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const markAllRead = useMarkAllReservationsRead();
  const [readAllConfirm, setReadAllConfirm] = useState(false);
  // Mobile only: the search/filter block takes half the screen, so it starts folded (desktop always shows it).
  const [filtersOpen, setFiltersOpen] = useState(false);

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );

  const selectedBranchIds = useMemo(
    () => selectionFromParam(branchParam, permittedBranches.map((b) => ({ value: b.id, label: '' }))),
    [branchParam, permittedBranches],
  );
  // A filter with nothing checked matches nothing: skip the request and show an empty list.
  const noneSelected = [status, depositStatus, branchParam].includes(NONE_SELECTED);

  const todayKst = getTodayKst();
  // The email-bounce filter ignores the date range; without "지난 건 포함" they show today onward.
  const queryParams: ListReservationsQuery = {
    ...(branchParam ? { branchIds: branchParam } : {}),
    ...(issueOnly
      ? { dateType: 'reserved' as const, ...(includePast ? {} : { dateFrom: todayKst }) }
      : { dateType, ...(dateFrom ? { dateFrom } : {}), ...(dateTo ? { dateTo } : {}) }),
    ...(status ? { status } : {}),
    ...(depositStatus ? { depositStatus } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(unreadOnly ? { unreadOnly: 'true' as const } : {}),
    ...(duplicatesOnly ? { duplicatesOnly: 'true' as const } : {}),
    ...(bouncedOnly ? { emailBounceStatus: 'BOUNCED' as const } : {}),
    ...(transferRequested ? { transferRequested: 'true' as const } : {}),
    sortBy,
    sortOrder,
    page,
    pageSize,
  };

  const bouncedQuery = useBouncedEmails(branchParam ? selectedBranchIds : []);
  const bouncedCount = (branchParam === NONE_SELECTED ? [] : (bouncedQuery.data ?? [])).filter(
    (b) => b.emailBounceStatus === 'BOUNCED' && (includePast || b.reservedDate >= todayKst),
  ).length;


  // Hold the list request until the entry defaults land in the URL (avoids a throwaway unfiltered request).
  const listQuery = useAdminReservations(queryParams, params.toString() !== '' && !noneSelected);
  const highlights = useRowHighlights();
  const rows = noneSelected ? [] : (listQuery.data?.data ?? []);
  const groupsQuery = useDuplicateGroups(branchParam, groupView && !noneSelected);
  const meta = noneSelected ? undefined : listQuery.data?.meta;

  function toggleSort(col: 'reservedAt' | 'createdAt') {
    setParams({ sortBy: col, sortOrder: sortBy === col && sortOrder === 'desc' ? 'asc' : 'desc' });
  }

  // 7일 looks back for request dates and ahead for visit dates. A preset counts as active whenever the range matches it.
  const presetRange = (preset: 'today' | 'week'): [string, string] =>
    preset === 'today'
      ? [todayKst, todayKst]
      : dateType === 'created'
        ? [addDaysYmd(todayKst, -6), todayKst]
        : [todayKst, addDaysYmd(todayKst, 6)];
  const isPresetActive = (preset: 'today' | 'week') => {
    const [from, to] = presetRange(preset);
    return !issueOnly && dateFrom === from && dateTo === to;
  };
  function applyDatePreset(preset: 'today' | 'week') {
    const [from, to] = presetRange(preset);
    setParams({ dateFrom: from, dateTo: to });
  }
  const presetClass = (preset: 'today' | 'week') => presetButtonClass(isPresetActive(preset));

  // Dates are recomputed at click time so a tab left open past midnight still gets the new day.
  const viewPresets = viewPresetsFor(todayKst);
  const isViewPresetActive = (key: ViewPreset) => {
    const p = viewPresets[key];
    return !issueOnly && dateType === p.dateType && dateFrom === p.dateFrom && dateTo === p.dateTo;
  };
  function applyViewPreset(key: ViewPreset) {
    const { dateType: dt, dateFrom: from, dateTo: to, sortBy: sb, sortOrder: so } = viewPresetsFor(getTodayKst())[key];
    setParams({ dateType: dt === 'created' ? 'created' : null, dateFrom: from, dateTo: to, sortBy: sb, sortOrder: so });
  }

  // Filters differing from the entry state (신규 예약 preset, everything else off), shown on the folded mobile toggle.
  const activeFilterCount = [
    !isViewPresetActive('new'), // also true while the email-bounce chip overrides the dates
    search.trim(),
    status,
    depositStatus,
    branchParam,
    unreadOnly,
    duplicatesOnly,
    transferRequested,
  ].filter(Boolean).length;

  function handleCopyEmail(e: React.MouseEvent, id: string, email: string) {
    e.stopPropagation();
    void copyText(email).then((ok) => {
      if (!ok) return;
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    });
  }

  return (
    <section className="space-y-4">
      <h1>예약 목록</h1>
      {/* Legacy-inspired crisp filter toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-(--separator) bg-white p-3.5 shadow-2xs">
        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          aria-expanded={filtersOpen}
          aria-controls="reservation-filters"
          data-testid="filters-toggle"
          className="inline-flex h-10 w-full items-center gap-2 rounded-xl bg-(--fill-3) px-3 text-[13px] font-semibold text-stone-700 sm:hidden"
        >
          <SlidersHorizontal className="h-4 w-4 text-stone-500" aria-hidden="true" />
          검색·필터
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-(--select-bg) px-1.5 text-[11px] font-bold text-(--select-fg)" data-testid="filters-active-count">
              {activeFilterCount}
            </span>
          )}
          <ChevronDown
            className={`ml-auto h-4 w-4 text-stone-400 transition-transform ${filtersOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {/* display:contents keeps the desktop flex-wrap row unchanged; on mobile the toggle hides it. */}
        <div id="reservation-filters" className={`${filtersOpen ? 'contents' : 'hidden'} sm:contents`}>
          {/* Search */}
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="고객명, 이메일, 메모, 예약ID 검색..."
              data-testid="search-input"
              className="h-10 w-full rounded-full border border-transparent bg-(--fill-3) pr-3 pl-9 text-[13px] outline-none placeholder:text-stone-500 focus:bg-white"
            />
          </div>

          {/* Combined Date Type + Date Range + Quick Presets */}
          <div className="flex flex-wrap items-center gap-1 rounded-[20px] bg-(--fill-3) px-2 py-1">
            <Select
              value={dateType}
              onChange={(v) => setParams({ dateType: v === 'created' ? 'created' : null })}
              aria-label="날짜 기준"
              data-testid="date-type-select"
              options={[
                { value: 'reserved', label: '방문일' },
                { value: 'created', label: '예약요청일' },
              ]}
              className="h-8 w-[5.5rem] rounded-md border-transparent bg-transparent px-1 font-semibold"
            />
            <span className="h-4 w-px bg-stone-200" aria-hidden="true" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setParams({ dateFrom: e.target.value })}
              disabled={issueOnly}
              title={issueOnly ? '이메일 오류 필터는 날짜 범위를 무시합니다' : undefined}
              aria-label="시작 날짜"
              className="h-8 bg-transparent px-1 text-xs text-stone-800 outline-none"
            />
            <span className="text-xs text-stone-400">~</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setParams({ dateTo: e.target.value })}
              disabled={issueOnly}
              aria-label="종료 날짜"
              className="h-8 bg-transparent px-1 text-xs text-stone-800 outline-none"
            />
            <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
            <button
              type="button"
              onClick={() => applyDatePreset('today')}
              aria-pressed={isPresetActive('today')}
              className={presetClass('today')}
            >
              오늘
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('week')}
              aria-pressed={isPresetActive('week')}
              className={presetClass('week')}
            >
              7일
            </button>
            <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
            {(Object.keys(viewPresets) as ViewPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyViewPreset(key)}
                aria-pressed={isViewPresetActive(key)}
                aria-label={viewPresets[key].title}
                title={viewPresets[key].title}
                data-testid={`preset-${key}`}
                className={`whitespace-nowrap ${presetButtonClass(isViewPresetActive(key))}`}
              >
                {viewPresets[key].label}
              </button>
            ))}
          </div>

          {/* Status */}
          <MultiSelect
            options={STATUS_FILTER_OPTIONS}
            selected={selectionFromParam(status, STATUS_FILTER_OPTIONS, (p) => selectedOf(STATUS_FILTER_OPTIONS, p))}
            onChange={(v) => setParams({ status: selectionToParam(v, STATUS_FILTER_OPTIONS.length) })}
            label="예약 상태"
            renderOption={(o) => <StatusBadge status={o.value} />}
            testId="status-filter"
            className="w-36"
          />

          {/* Deposit Status */}
          <MultiSelect
            options={DEPOSIT_OPTIONS}
            selected={selectionFromParam(depositStatus, DEPOSIT_OPTIONS, (p) => selectedOf(DEPOSIT_OPTIONS, p))}
            onChange={(v) => setParams({ depositStatus: selectionToParam(v, DEPOSIT_OPTIONS.length) })}
            label="예약금 상태"
            testId="deposit-filter"
            className="w-40"
          />

          {/* Branch Multi-Select */}
          <div className="w-full sm:w-44">
            <BranchMultiSelect
              branches={permittedBranches}
              selectedIds={selectedBranchIds}
              onChange={(next) => setParams({ branchIds: selectionToParam(next, permittedBranches.length) })}
            />
          </div>

          {/* Duplicate suspect filter chip */}
          <button
            type="button"
            onClick={() => setParams({ duplicatesOnly: !duplicatesOnly, dupView: null })}
            data-testid="duplicates-only-btn"
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
              duplicatesOnly
                ? 'border-transparent bg-purple-100 text-purple-900'
                : 'border-transparent bg-(--fill-3) text-purple-700 hover:bg-(--fill-2)'
            }`}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            중복 의심 ({meta?.duplicateCount ?? 0})
          </button>
          {duplicatesOnly && (
            <div className="segmented h-10 shrink-0 text-xs font-semibold">
              {(['groups', 'list'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={(v === 'groups') === groupView}
                  data-testid={`dup-view-${v}`}
                  onClick={() => setParams({ dupView: v === 'list' ? 'list' : null })}
                  className="h-full px-3 text-stone-700"
                >
                  {v === 'groups' ? '그룹 보기' : '목록 보기'}
                </button>
              ))}
            </div>
          )}

          {/* Bounced email filter chip */}
          <button
            type="button"
            onClick={() => setParams({ emailBounceStatus: bouncedOnly ? null : 'BOUNCED', includePast: null })}
            data-testid="bounced-only-btn"
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
              bouncedOnly
                ? 'border-transparent bg-rose-100 text-rose-900'
                : 'border-transparent bg-(--fill-3) text-rose-700 hover:bg-(--fill-2)'
            }`}
          >
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            이메일 오류 ({bouncedCount})
          </button>
          {issueOnly && (
            <label className="inline-flex h-10 shrink-0 items-center gap-1.5 text-xs font-semibold text-rose-800">
              <input
                type="checkbox"
                checked={includePast}
                onChange={(e) => setParams({ includePast: e.target.checked })}
                data-testid="bounced-include-past"
                className="h-3.5 w-3.5 accent-rose-700"
              />
              지난 건 포함
            </label>
          )}

          {/* "변경 문의중" filter chip: confirmed reservations waiting on a 지점 변경 요청 answer */}
          <button
            type="button"
            aria-pressed={transferRequested}
            onClick={() => setParams({ transferRequested: !transferRequested })}
            data-testid="transfer-requested-btn"
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
              transferRequested
                ? 'border-transparent bg-(--select-bg) text-(--select-fg)'
                : 'border-transparent bg-(--fill-3) text-stone-700 hover:bg-(--fill-2)'
            }`}
          >
            <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
            변경 문의중
          </button>

          {/* Unread filter chip */}
          <label
            className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
              unreadOnly
                ? 'border-transparent bg-(--select-bg) text-(--select-fg)'
                : 'border-transparent bg-(--fill-3) text-stone-700 hover:bg-(--fill-2)'
            }`}
          >
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setParams({ unreadOnly: e.target.checked })}
              data-testid="unread-only-checkbox"
              className="h-3.5 w-3.5 accent-(--select-fg)"
            />
            안 읽음
          </label>
        </div>

        {/* Right actions: count + refresh + manual create */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 whitespace-nowrap">
          {rows.some((r) => !r.isRead) && (
            <button
              type="button"
              onClick={() => setReadAllConfirm(true)}
              data-testid="read-all-btn"
              className="inline-flex h-10 shrink-0 items-center rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              전체 읽음
            </button>
          )}
          <span className="shrink-0 text-xs font-bold text-stone-700" data-testid="list-total">
            총 <span className="text-stone-900">{meta?.total ?? 0}</span> 건
          </span>
          <Select
            value={String(pageSize)}
            onChange={(v) => setParams({ pageSize: v === '50' ? null : v })}
            aria-label="페이지당 건수"
            data-testid="page-size-select"
            options={['50', '100', '200'].map((n) => ({ value: n, label: `${n}개씩` }))}
            className="h-10 w-24 shrink-0 rounded-xl border-stone-200 bg-white px-2.5"
          />
          {can.canCreateReservation && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              data-testid="open-create-btn"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#8B2635] px-3.5 text-xs font-bold text-white hover:bg-[#731F2B]"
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

      {groupView ? (
        <DuplicateGroups
          groups={noneSelected ? [] : (groupsQuery.data ?? [])}
          loading={groupsQuery.isLoading}
          onOpen={openReservation}
        />
      ) : (
        <>
      {/* Desktop table (legacy column order including inline memo columns) */}
      <div className="hidden overflow-x-auto rounded-2xl border border-(--separator) bg-white shadow-2xs md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-(--separator-soft) text-[11px] text-stone-500">
            <tr>
              <th className="w-12 px-3 py-3 text-center font-semibold">NO.</th>
              <th className="px-3 py-3 text-center font-semibold">
                <button
                  type="button"
                  onClick={() => toggleSort('reservedAt')}
                  className="inline-flex items-center gap-1 hover:text-stone-900"
                >
                  방문 일시 {sortBy === 'reservedAt' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
                </button>
              </th>
              <th className="px-3 py-3 text-center font-semibold">지점</th>
              <th className="px-3 py-3 text-center font-semibold">고객명</th>
              <th className="px-3 py-3 text-center font-semibold">이메일</th>
              <th className="px-3 py-3 text-center font-semibold">인원</th>
              <th className="px-3 py-3 text-center font-semibold">상태</th>
              <th className="px-3 py-3 text-center font-semibold">예약금</th>
              <th className="px-3 py-3 text-center font-semibold">고객 메모</th>
              <th className="px-3 py-3 text-center font-semibold">관리자 메모</th>
              <th className="px-3 py-3 text-center font-semibold">비공개 메모</th>
              <th className="px-3 py-3 text-center font-semibold">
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
          <tbody data-stale={listQuery.isPlaceholderData} className="divide-y divide-stone-100">
            {listQuery.isLoading ? (
              <tr>
                <td colSpan={12}>
                  <Spinner />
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
                  onClick={() => openReservation(r.id)}
                  data-testid={`res-row-${r.reservationCode}`}
                  data-highlight={highlightProps(highlights[r.id])['data-highlight']}
                  className={`cursor-pointer hover:bg-(--fill-4) active:bg-(--fill-3) ${highlightProps(highlights[r.id]).className}`}
                >
                  <td className="px-3 py-3.5 text-center font-mono text-stone-500">{(page - 1) * pageSize + idx + 1}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-center">
                    <div className="font-mono font-bold text-stone-900">{r.reservedDate}</div>
                    <div className="font-mono text-[11px] text-stone-500">{r.slotTime}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-center text-stone-700">{r.branchNameKo}</td>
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
                    <div className="flex items-center gap-1 font-mono text-[10px] text-stone-400">
                      <span>{r.reservationCode}</span>
                      {!r.isRead && <NewBadge />}
                    </div>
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
                  <td className="whitespace-nowrap px-3 py-3.5 text-center">
                    <span className="inline-flex flex-col items-center gap-1">
                      <StatusBadge status={r.displayStatus ?? r.status} />
                      <TransferRequestBadge requestedAt={r.transferRequestedAt} />
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-center">
                    <span className="inline-block rounded-lg border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-semibold text-stone-600">
                      {depositLabel(r.depositStatus, r.depositAmountUsd, r.depositCapturedAmountUsd)}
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
                  <td className="whitespace-nowrap px-3 py-3.5 text-center font-mono text-[11px] text-stone-500">
                    {toKstDateTime(r.createdAt).slice(0, 10)}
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
            onClick={() => openReservation(r.id)}
            data-testid={`res-card-${r.reservationCode}`}
            data-highlight={highlightProps(highlights[r.id])['data-highlight']}
            className={`block w-full rounded-[22px] bg-white p-4 text-left shadow-sm ${highlightProps(highlights[r.id]).className}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-stone-900">{r.reservationCode}</span>
                {!r.isRead && <NewBadge />}
              </span>
              <span className="flex items-center gap-1">
                <TransferRequestBadge requestedAt={r.transferRequestedAt} />
                <StatusBadge status={r.displayStatus ?? r.status} />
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
            <div className="mt-1.5 flex flex-wrap gap-1">
              <span className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                예약금 {depositLabel(r.depositStatus, r.depositAmountUsd, r.depositCapturedAmountUsd)}
              </span>
              {r.emailBounceStatus === 'BOUNCED' && (
                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">메일 반송</span>
              )}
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
            onClick={() => setPage(page - 1)}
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
            onClick={() => setPage(page + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

        </>
      )}

      {readAllConfirm && (
        <ModalFrame title="전체 읽음" onClose={() => setReadAllConfirm(false)} busy={markAllRead.isPending} testId="read-all-dialog">
          <p className="text-stone-700">
            {branchParam ? '선택한 지점' : '볼 수 있는 모든 지점'}의 읽지 않은 예약을 모두 읽음 처리하시겠습니까? 날짜·검색 등 다른
            필터와 관계없이 적용되며, 내 계정에서만 읽음으로 바뀝니다.
          </p>
          {markAllRead.error && (
            <p role="alert" className="text-red-700">
              {formatApiError(markAllRead.error)}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={markAllRead.isPending}
              onClick={() => setReadAllConfirm(false)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={markAllRead.isPending}
              data-testid="read-all-confirm-btn"
              onClick={() => markAllRead.mutate(branchParam || undefined, { onSuccess: () => setReadAllConfirm(false) })}
              className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
            >
              {markAllRead.isPending ? '처리 중...' : '전체 읽음'}
            </button>
          </div>
        </ModalFrame>
      )}

      <CreateReservationModal
        open={createOpen}
        branches={permittedBranches}
        onClose={() => setCreateOpen(false)}
        onCreated={openReservation}
      />
    </section>
  );
}
