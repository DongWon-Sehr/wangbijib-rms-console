import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatApiError } from '../../api/client';
import { useBranches, type AdminMe } from '../../api/queries';
import {
  BranchMultiSelect,
  NONE_SELECTED,
  selectionFromParam,
  selectionToParam,
} from '../../components/ui/BranchMultiSelect';
import { Select } from '../../components/ui/Select';
import { getTodayKst } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { formatUsd } from '../reservations/deposit';
import { apiJson } from '../settings/api';
import {
  countryFlag,
  countryLabel,
  countrySlices,
  formatRate,
  presetRange,
  rangeError,
  rankCountries,
  type AnalyticsOverview,
  type CountryBasis,
  type GroupBy,
  type Preset,
} from './analytics';
import { Spinner } from '../../components/ui/Spinner';
import { DateInput } from '../../components/ui/DateInput';

const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: '7d', label: '최근 7일' },
  { id: '30d', label: '최근 30일' },
  { id: 'month', label: '이번 달' },
  { id: 'custom', label: '직접 지정' },
];
const GROUPS: Array<{ id: GroupBy; label: string }> = [
  { id: 'day', label: '일별' },
  { id: 'week', label: '주별' },
  { id: 'month', label: '월별' },
];

const card = 'rounded-2xl border border-(--separator) bg-white p-4';

const BRAND = '#8B2635';
// Donut slots in fixed order (palette validator: CVD/normal-vision pass; low contrast relieved by legend + table); gray = 기타.
const DONUT = ['#8B2635', '#257de0', '#f47230', '#00b894', '#f2a600'];
const DONUT_OTHER = '#a8a29e';
// Donut slices, bar rows and the folded table all show the same top countries in the same colors.
const TOP_COUNTRIES = DONUT.length;
// null (zero denominator) stays a gap, not 0%.
const pct = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 10);
const pctTick = (v: number) => `${v}%`;
// Thousands separators everywhere counts appear (KPIs, tables, axes, tooltips).
const num = (v: number) => v.toLocaleString('en-US');
const axis = { fontSize: 11, fill: '#78716c' };

function ChartBox({ testId, label, height = 220, children }: { testId: string; label: string; height?: number; children: ReactElement }) {
  return (
    <div className="mb-3" style={{ height }} data-testid={testId} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function Table({ head, children, testId }: { head: string[]; children: ReactNode; testId: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs" data-testid={testId}>
        <thead className="border-b border-stone-200 text-stone-500">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`whitespace-nowrap py-2 pr-2 ${i > 0 ? 'text-right' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">{children}</tbody>
      </table>
    </div>
  );
}

export function AnalyticsPage({ me }: { me: AdminMe }) {
  const can = useCan(me);
  const branchesQuery = useBranches();
  const today = getTodayKst();

  // `?preset=7d|30d|month|custom&dateFrom=&dateTo=&groupBy=&branchIds=&countryBasis=visited` (URL is the single source of truth).
  const [params, setSearchParams] = useSearchParams();
  const rawPreset = params.get('preset');
  const preset: Preset = rawPreset === '7d' || rawPreset === 'month' || rawPreset === 'custom' ? rawPreset : '30d';
  const rawGroup = params.get('groupBy');
  const groupBy: GroupBy = rawGroup === 'week' || rawGroup === 'month' ? rawGroup : 'day';
  const { dateFrom, dateTo } =
    preset === 'custom' ? { dateFrom: params.get('dateFrom') ?? '', dateTo: params.get('dateTo') ?? '' } : presetRange(preset, today);
  const branchParam = params.get('branchIds') ?? '';
  const noneSelected = branchParam === NONE_SELECTED;
  const countryBasis: CountryBasis = params.get('countryBasis') === 'visited' ? 'visited' : 'reservations';
  function setParams(patch: Record<string, string | null>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  }

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );

  const invalid = rangeError(dateFrom, dateTo);
  const q = useQuery({
    queryKey: ['admin', 'analytics', 'overview', dateFrom, dateTo, groupBy, branchParam],
    enabled: !invalid && !noneSelected,
    placeholderData: keepPreviousData,
    queryFn: () => {
      const qs = new URLSearchParams({ dateFrom, dateTo, groupBy });
      // Empty = every branch the user may see; the API scopes MANAGER/VIEWER itself.
      if (branchParam) qs.set('branchIds', branchParam);
      return apiJson<AnalyticsOverview>(`/admin/analytics/overview?${qs}`);
    },
  });

  const d = q.data;
  const [showAllCountries, setShowAllCountries] = useState(false);
  const slices = useMemo(() => countrySlices(d?.byCountry ?? [], TOP_COUNTRIES, countryBasis), [d, countryBasis]);
  const sliceColor = (code: string, i: number) => (code === 'OTHER' ? DONUT_OTHER : DONUT[i]!);
  const countries = useMemo(() => rankCountries(d?.byCountry ?? [], countryBasis), [d, countryBasis]);
  const basisLabel = countryBasis === 'visited' ? '유효 예약' : '예약';
  const s = d?.summary;

  return (
    <section className="space-y-4">
      <div className={`${card} space-y-3`}>
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-stone-500" />
          <h1 className="text-base font-bold text-stone-900">
            <span className="font-semibold text-stone-500">통계 · </span>예약현황 통계
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 font-semibold">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`analytics-preset-${p.id}`}
                aria-pressed={preset === p.id}
                onClick={() =>
                  setParams(
                    p.id === 'custom'
                      ? { preset: 'custom', dateFrom, dateTo }
                      : { preset: p.id === '30d' ? null : p.id, dateFrom: null, dateTo: null },
                  )
                }
                className={`rounded-lg px-3 py-1.5 ${preset === p.id ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <DateInput
            aria-label="시작 날짜"
            data-testid="analytics-date-from"
            value={dateFrom}
            onChange={(e) => setParams({ preset: 'custom', dateFrom: e.target.value, dateTo })}
            className="h-9 rounded-lg border border-stone-200 px-2.5"
          />
          <span className="text-stone-400">~</span>
          <DateInput
            aria-label="종료 날짜"
            data-testid="analytics-date-to"
            value={dateTo}
            onChange={(e) => setParams({ preset: 'custom', dateFrom, dateTo: e.target.value })}
            className="h-9 rounded-lg border border-stone-200 px-2.5"
          />
          <Select
            aria-label="집계 단위"
            data-testid="analytics-group-by"
            value={groupBy}
            onChange={(v) => setParams({ groupBy: v === 'day' ? null : v })}
            options={GROUPS.map((g) => ({ value: g.id, label: g.label }))}
            className="h-9 w-24 rounded-lg border-stone-200 bg-white px-2.5"
          />
          <div className="w-48">
            <BranchMultiSelect
              branches={permittedBranches}
              selectedIds={selectionFromParam(branchParam, permittedBranches.map((b) => ({ value: b.id, label: '' })))}
              onChange={(next) => setParams({ branchIds: selectionToParam(next, permittedBranches.length) })}
            />
          </div>
        </div>
      </div>

      {(invalid || q.error) && (
        <div role="alert" data-testid="analytics-error" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {invalid ?? formatApiError(q.error)}
        </div>
      )}

      {noneSelected ? (
        <div className={`${card} p-8 text-center text-sm text-stone-500`} data-testid="analytics-none">
          선택한 지점이 없습니다.
        </div>
      ) : q.isLoading && !invalid ? (
        <div className={card}>
          <Spinner label="통계를 집계하고 있습니다..." />
        </div>
      ) : d && s && !invalid ? (
        <div data-stale={q.isPlaceholderData} className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="analytics-kpis">
            {[
              ['유효 예약', `${num(s.bookedTeams)}팀`, `전체 ${num(s.totalReservations)}건 · ${num(s.totalPax)}명`],
              ['노쇼율', formatRate(s.noShowRate), `노쇼 ${num(s.noShowCount)}건 · 확정 ${num(s.confirmedCount)}건`],
              ['취소율', formatRate(s.cancelRate), `취소 ${num(s.cancelledCount)}건`],
              ['예약금 순승인액', formatUsd(s.depositCapturedUsd), `수수료 차감 순정산 ${formatUsd(s.depositNetSettlementUsd)}`],
            ].map(([label, value, sub]) => (
              <div key={label} className={card}>
                <div className="text-xs text-stone-500">{label}</div>
                <div className="mt-1 font-mono text-lg font-bold text-stone-900">{value}</div>
                <div className="mt-0.5 text-[11px] text-stone-400">{sub}</div>
              </div>
            ))}
          </div>

          <div className={card}>
            <h2 className="mb-3 text-sm font-bold text-stone-900">기간별 추이 ({GROUPS.find((g) => g.id === d.period.groupBy)?.label})</h2>
            {d.trend.length > 0 && (
              <ChartBox testId="analytics-trend-chart" label="기간별 확정·노쇼·취소 건수 추이">
                <BarChart data={d.trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="bucket" tick={axis} />
                  <YAxis allowDecimals={false} tickFormatter={num} tick={axis} width={32} />
                  <Tooltip formatter={(v) => num(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="confirmed" name="확정" stackId="s" fill="#059669" maxBarSize={48} isAnimationActive={false} />
                  <Bar dataKey="noShow" name="노쇼" stackId="s" fill="#d97706" maxBarSize={48} isAnimationActive={false} />
                  <Bar dataKey="cancelled" name="취소" stackId="s" fill="#e11d48" maxBarSize={48} isAnimationActive={false} />
                </BarChart>
              </ChartBox>
            )}
            <Table testId="analytics-trend" head={['구간', '예약', '확정', '노쇼', '취소']}>
              {d.trend.map((t) => (
                <tr key={t.bucket}>
                  <td className="py-2 pr-2 font-mono text-stone-800">
                    {t.bucket}
                  </td>
                  <td className="py-2 pr-2 text-right font-mono">{num(t.reservations)}</td>
                  <td className="py-2 pr-2 text-right font-mono text-emerald-700">{num(t.confirmed)}</td>
                  <td className="py-2 pr-2 text-right font-mono text-amber-700">{num(t.noShow)}</td>
                  <td className="py-2 text-right font-mono text-rose-700">{num(t.cancelled)}</td>
                </tr>
              ))}
            </Table>
            {d.trend.length === 0 && <p className="py-4 text-center text-xs text-stone-400">기간 내 데이터가 없습니다.</p>}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className={card}>
              <h2 className="mb-3 text-sm font-bold text-stone-900">지점별 예약 · 노쇼율</h2>
              {d.byBranch.length > 0 && (
                <ChartBox testId="analytics-branch-chart" label="지점별 노쇼율 비교">
                  <BarChart
                    data={d.byBranch.map((b) => ({
                      name: b.branchNameKo.replace(/^왕비집\s*/, ''),
                      noShow: pct(b.noShowRate),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="name" tick={axis} />
                    <YAxis domain={[0, 100]} tickFormatter={pctTick} tick={axis} width={40} />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="noShow" name="노쇼율" fill="#d97706" maxBarSize={48} isAnimationActive={false} />
                  </BarChart>
                </ChartBox>
              )}
              <Table testId="analytics-by-branch" head={['지점', '유효 예약', '노쇼율', '순승인', '순정산']}>
                {d.byBranch.map((b) => (
                  <tr key={b.branchId}>
                    <td className="py-2 pr-2 font-medium text-stone-800">
                      {b.branchNameKo}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">
                      {num(b.bookedTeams)}팀
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">{formatRate(b.noShowRate)}</td>
                    <td className="py-2 pr-2 text-right font-mono">{formatUsd(b.depositCapturedUsd)}</td>
                    <td className="py-2 text-right font-mono">{formatUsd(b.depositNetSettlementUsd)}</td>
                  </tr>
                ))}
              </Table>
            </div>

            <div className={card}>
              <h2 className="mb-3 text-sm font-bold text-stone-900">시간대별 예약</h2>
              {d.bySlotTime.length > 0 && (
                <ChartBox testId="analytics-slot-chart" label="시간대별 유효 예약 팀 수">
                  <BarChart data={d.bySlotTime}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="slotTime" tick={axis} />
                    <YAxis allowDecimals={false} tickFormatter={num} tick={axis} width={32} />
                    <Tooltip formatter={(v) => num(Number(v))} />
                    <Bar dataKey="bookedTeams" name="유효 예약(팀)" fill={BRAND} maxBarSize={48} isAnimationActive={false} />
                  </BarChart>
                </ChartBox>
              )}
              <Table testId="analytics-by-slot" head={['시간', '유효 예약']}>
                {d.bySlotTime.map((t) => (
                  <tr key={t.slotTime}>
                    <td className="py-2 pr-2 font-mono text-stone-800">
                      {t.slotTime}
                    </td>
                    <td className="py-2 text-right font-mono">{num(t.bookedTeams)}팀</td>
                  </tr>
                ))}
              </Table>
            </div>
          </div>

          <div className={card}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-stone-900">전화번호 기준 국가별 분포</h2>
              <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 text-xs font-semibold" role="group" aria-label="점유율·순위 기준">
                {(
                  [
                    ['reservations', '예약 건수'],
                    ['visited', '유효 예약 건수'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`analytics-country-basis-${id}`}
                    aria-pressed={countryBasis === id}
                    onClick={() => setParams({ countryBasis: id === 'reservations' ? null : id })}
                    className={`rounded-lg px-3 py-1.5 ${countryBasis === id ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {d.byCountry.length > 0 && (
              <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div>
                <ChartBox testId="analytics-country-donut" label={`국가별 ${basisLabel} 점유율 (상위 ${TOP_COUNTRIES}개국 + 기타)`} height={210}>
                  <PieChart>
                    <Pie
                      data={slices}
                      dataKey="count"
                      nameKey="name"
                      innerRadius="55%"
                      outerRadius="85%"
                      stroke="#fff"
                      strokeWidth={2}
                      isAnimationActive={false}
                    >
                      {slices.map((sl, i) => (
                        <Cell key={sl.code} fill={sliceColor(sl.code, i)} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => num(Number(v))} />
                  </PieChart>
                </ChartBox>
                {/* Highest basis count first, left to right; 기타 always last. */}
                <ul className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-stone-600" data-testid="analytics-country-legend">
                  {slices.map((sl, i) => (
                    <li key={sl.code} className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full" style={{ background: sliceColor(sl.code, i) }} aria-hidden="true" />
                      {sl.name}
                    </li>
                  ))}
                </ul>
              </div>
              <ChartBox
                testId="analytics-country-chart"
                label={`국가별 ${basisLabel} 건수 (상위 ${TOP_COUNTRIES}개국)`}
                height={Math.min(TOP_COUNTRIES, d.byCountry.length) * 32 + 40}
              >
                <BarChart layout="vertical" data={slices.filter((sl) => sl.code !== 'OTHER')}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis type="number" allowDecimals={false} tickFormatter={num} tick={axis} />
                  <YAxis type="category" dataKey="name" tick={axis} width={110} />
                  <Tooltip formatter={(v) => num(Number(v))} />
                  <Bar dataKey="count" name={basisLabel} maxBarSize={28} isAnimationActive={false}>
                    {slices
                      .filter((sl) => sl.code !== 'OTHER')
                      .map((sl, i) => (
                        <Cell key={sl.code} fill={sliceColor(sl.code, i)} />
                      ))}
                  </Bar>
                </BarChart>
              </ChartBox>
              </div>
            )}
            <Table testId="analytics-by-country" head={['국가', '예약', '유효 예약', '인원', '점유율', '취소율', '유효 예약율']}>
              {(showAllCountries ? countries : countries.slice(0, TOP_COUNTRIES)).map((c) => (
                <tr key={c.countryCode}>
                  <td className="whitespace-nowrap py-2 pr-2 font-medium text-stone-800">
                    <span aria-hidden="true">{countryFlag(c.countryCode)}</span> {countryLabel(c.countryCode)}
                  </td>
                  <td className="py-2 pr-2 text-right font-mono">{num(c.reservations)}</td>
                  <td className="py-2 pr-2 text-right font-mono">{num(c.visitedCount)}</td>
                  <td className="py-2 pr-2 text-right font-mono">{num(c.pax)}</td>
                  <td className="py-2 pr-2 text-right font-mono">{formatRate(c.basisShare)}</td>
                  <td className="py-2 pr-2 text-right font-mono">{formatRate(c.cancelRate)}</td>
                  <td className="py-2 text-right font-mono">{formatRate(c.visitedRate)}</td>
                </tr>
              ))}
            </Table>
            <p className="mt-2 text-[11px] leading-relaxed text-stone-500" data-testid="analytics-country-note">
              점유율 = 이 나라 {basisLabel} / 전체 {basisLabel} (위에서 고른 기준) · 유효 예약 = 방문 완료 · 취소율 = 취소 / 이 나라 예약 · 유효 예약율 = 방문 완료 / 이 나라 예약 (앞으로 올 확정 예약은 아직 어느 쪽에도 안 들어감)
            </p>
            {d.byCountry.length > TOP_COUNTRIES && (
              <button
                type="button"
                onClick={() => setShowAllCountries((v) => !v)}
                aria-expanded={showAllCountries}
                data-testid="analytics-country-more"
                className="mt-2 w-full rounded-lg border border-stone-200 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-50"
              >
                {showAllCountries ? '접기' : '더보기'}
              </button>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
