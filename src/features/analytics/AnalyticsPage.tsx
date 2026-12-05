import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatApiError } from '../../api/client';
import { useBranches, type AdminMe } from '../../api/queries';
import { BranchMultiSelect } from '../../components/ui/BranchMultiSelect';
import { getTodayKst } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { formatUsd } from '../reservations/deposit';
import { apiJson } from '../settings/api';
import { countryFlag, countryLabel, countrySlices, formatRate, presetRange, rangeError, type AnalyticsOverview, type GroupBy, type Preset } from './analytics';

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

const card = 'rounded-2xl border border-[#E7E2DA] bg-white p-4';

const BRAND = '#8B2635';
// Donut slots in fixed order (palette validator: CVD/normal-vision pass; low contrast relieved by legend + table); gray = 기타.
const DONUT = ['#8B2635', '#257de0', '#f47230', '#00b894', '#f2a600'];
const DONUT_OTHER = '#a8a29e';
// null (zero denominator) stays a gap, not 0%.
const pct = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 10);
const pctTick = (v: number) => `${v}%`;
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
              <th key={h} className={`py-2 pr-2 ${i > 0 ? 'text-right' : ''}`}>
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

  // `?preset=7d|30d|month|custom&dateFrom=&dateTo=&groupBy=&branchIds=` (URL is the single source of truth).
  const [params, setSearchParams] = useSearchParams();
  const rawPreset = params.get('preset');
  const preset: Preset = rawPreset === '7d' || rawPreset === 'month' || rawPreset === 'custom' ? rawPreset : '30d';
  const rawGroup = params.get('groupBy');
  const groupBy: GroupBy = rawGroup === 'week' || rawGroup === 'month' ? rawGroup : 'day';
  const { dateFrom, dateTo } =
    preset === 'custom' ? { dateFrom: params.get('dateFrom') ?? '', dateTo: params.get('dateTo') ?? '' } : presetRange(preset, today);
  const branchIds = useMemo(() => (params.get('branchIds') ?? '').split(',').filter(Boolean), [params]);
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
    queryKey: ['admin', 'analytics', 'overview', dateFrom, dateTo, groupBy, branchIds.join(',')],
    enabled: !invalid,
    queryFn: () => {
      const qs = new URLSearchParams({ dateFrom, dateTo, groupBy });
      // Empty = every branch the user may see; the API scopes MANAGER/VIEWER itself.
      if (branchIds.length > 0) qs.set('branchIds', branchIds.join(','));
      return apiJson<AnalyticsOverview>(`/admin/analytics/overview?${qs}`);
    },
  });

  const d = q.data;
  const s = d?.summary;

  return (
    <section className="space-y-4">
      <div className={`${card} space-y-3`}>
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[#8B2635]" />
          <h1 className="text-base font-bold text-stone-900">예약 · 보증금 통계</h1>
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
                className={`rounded-lg px-3 py-1.5 ${preset === p.id ? 'bg-[#8B2635] text-white' : 'text-stone-600'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <input
            type="date"
            aria-label="시작 날짜"
            data-testid="analytics-date-from"
            value={dateFrom}
            onChange={(e) => setParams({ preset: 'custom', dateFrom: e.target.value, dateTo })}
            className="h-9 rounded-lg border border-stone-200 px-2.5"
          />
          <span className="text-stone-400">~</span>
          <input
            type="date"
            aria-label="종료 날짜"
            data-testid="analytics-date-to"
            value={dateTo}
            onChange={(e) => setParams({ preset: 'custom', dateFrom, dateTo: e.target.value })}
            className="h-9 rounded-lg border border-stone-200 px-2.5"
          />
          <select
            aria-label="집계 단위"
            data-testid="analytics-group-by"
            value={groupBy}
            onChange={(e) => setParams({ groupBy: e.target.value === 'day' ? null : e.target.value })}
            className="h-9 rounded-lg border border-stone-200 px-2.5"
          >
            {GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
          <div className="w-48">
            <BranchMultiSelect
              branches={permittedBranches}
              selectedIds={branchIds}
              onChange={(next) => setParams({ branchIds: next.join(',') || null })}
            />
          </div>
        </div>
      </div>

      {(invalid || q.error) && (
        <div role="alert" data-testid="analytics-error" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {invalid ?? formatApiError(q.error)}
        </div>
      )}

      {q.isLoading && !invalid ? (
        <div className={`${card} p-8 text-center text-sm text-stone-500`}>통계를 집계하고 있습니다...</div>
      ) : d && s && !invalid ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="analytics-kpis">
            {[
              ['유효 예약', `${s.bookedTeams}팀`, `전체 ${s.totalReservations}건 · ${s.totalPax}명`],
              ['슬롯 예약율', formatRate(s.bookingRate), `${s.bookedTeams} / ${s.totalSlotCapacity} 슬롯`],
              ['노쇼율', formatRate(s.noShowRate), `노쇼 ${s.noShowCount}건 · 확정 ${s.confirmedCount}건`],
              ['취소율', formatRate(s.cancelRate), `취소 ${s.cancelledCount}건`],
              ['보증금 순매입액', formatUsd(s.depositCapturedUsd), `수수료 차감 순정산 ${formatUsd(s.depositNetSettlementUsd)}`],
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
              <ChartBox testId="analytics-trend-chart" label="기간별 확정·노쇼·취소 건수와 예약율 추이">
                <ComposedChart data={d.trend.map((t) => ({ ...t, rate: pct(t.bookingRate) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="bucket" tick={axis} />
                  <YAxis yAxisId="n" allowDecimals={false} tick={axis} width={32} />
                  <YAxis yAxisId="r" orientation="right" domain={[0, 100]} tickFormatter={pctTick} tick={axis} width={40} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="n" dataKey="confirmed" name="확정" stackId="s" fill="#059669" maxBarSize={48} isAnimationActive={false} />
                  <Bar yAxisId="n" dataKey="noShow" name="노쇼" stackId="s" fill="#d97706" maxBarSize={48} isAnimationActive={false} />
                  <Bar yAxisId="n" dataKey="cancelled" name="취소" stackId="s" fill="#e11d48" maxBarSize={48} isAnimationActive={false} />
                  <Line yAxisId="r" dataKey="rate" name="예약율(%)" stroke={BRAND} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                </ComposedChart>
              </ChartBox>
            )}
            <Table testId="analytics-trend" head={['구간', '예약', '확정', '노쇼', '취소', '예약율']}>
              {d.trend.map((t) => (
                <tr key={t.bucket}>
                  <td className="py-2 pr-2 font-mono text-stone-800">
                    {t.bucket}
                  </td>
                  <td className="py-2 pr-2 text-right font-mono">{t.reservations}</td>
                  <td className="py-2 pr-2 text-right font-mono text-emerald-700">{t.confirmed}</td>
                  <td className="py-2 pr-2 text-right font-mono text-amber-700">{t.noShow}</td>
                  <td className="py-2 pr-2 text-right font-mono text-rose-700">{t.cancelled}</td>
                  <td className="py-2 text-right font-mono">{formatRate(t.bookingRate)}</td>
                </tr>
              ))}
            </Table>
            {d.trend.length === 0 && <p className="py-4 text-center text-xs text-stone-400">기간 내 데이터가 없습니다.</p>}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className={card}>
              <h2 className="mb-3 text-sm font-bold text-stone-900">지점별 예약율 · 노쇼율</h2>
              {d.byBranch.length > 0 && (
                <ChartBox testId="analytics-branch-chart" label="지점별 예약율과 노쇼율 비교">
                  <BarChart
                    data={d.byBranch.map((b) => ({
                      name: b.branchNameKo.replace(/^왕비집\s*/, ''),
                      booking: pct(b.bookingRate),
                      noShow: pct(b.noShowRate),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="name" tick={axis} />
                    <YAxis domain={[0, 100]} tickFormatter={pctTick} tick={axis} width={40} />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="booking" name="예약율" fill={BRAND} maxBarSize={48} isAnimationActive={false} />
                    <Bar dataKey="noShow" name="노쇼율" fill="#d97706" maxBarSize={48} isAnimationActive={false} />
                  </BarChart>
                </ChartBox>
              )}
              <Table testId="analytics-by-branch" head={['지점', '예약/정원', '예약율', '노쇼율', '순매입', '순정산']}>
                {d.byBranch.map((b) => (
                  <tr key={b.branchId}>
                    <td className="py-2 pr-2 font-medium text-stone-800">
                      {b.branchNameKo}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">
                      {b.bookedTeams}/{b.slotCapacity}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">{formatRate(b.bookingRate)}</td>
                    <td className="py-2 pr-2 text-right font-mono">{formatRate(b.noShowRate)}</td>
                    <td className="py-2 pr-2 text-right font-mono">{formatUsd(b.depositCapturedUsd)}</td>
                    <td className="py-2 text-right font-mono">{formatUsd(b.depositNetSettlementUsd)}</td>
                  </tr>
                ))}
              </Table>
            </div>

            <div className={card}>
              <h2 className="mb-3 text-sm font-bold text-stone-900">시간대별 슬롯 점유율</h2>
              {d.bySlotTime.length > 0 && (
                <ChartBox testId="analytics-slot-chart" label="시간대별 슬롯 점유율">
                  <BarChart data={d.bySlotTime.map((t) => ({ slotTime: t.slotTime, rate: pct(t.bookingRate) }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="slotTime" tick={axis} />
                    <YAxis domain={[0, 100]} tickFormatter={pctTick} tick={axis} width={40} />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Bar dataKey="rate" name="예약율" fill={BRAND} maxBarSize={48} isAnimationActive={false} />
                  </BarChart>
                </ChartBox>
              )}
              <Table testId="analytics-by-slot" head={['시간', '예약/정원', '예약율']}>
                {d.bySlotTime.map((t) => (
                  <tr key={t.slotTime}>
                    <td className="py-2 pr-2 font-mono text-stone-800">
                      {t.slotTime}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">
                      {t.bookedTeams}/{t.slotCapacity}
                    </td>
                    <td className="py-2 text-right font-mono">{formatRate(t.bookingRate)}</td>
                  </tr>
                ))}
              </Table>
            </div>
          </div>

          <div className={card}>
            <h2 className="mb-3 text-sm font-bold text-stone-900">전화번호 기준 국가별 분포</h2>
            {d.byCountry.length > 0 && (
              <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <ChartBox testId="analytics-country-donut" label="국가별 예약 점유율 (상위 5개국 + 기타)" height={240}>
                <PieChart>
                  <Pie
                    data={countrySlices(d.byCountry)}
                    dataKey="reservations"
                    nameKey="name"
                    innerRadius="55%"
                    outerRadius="80%"
                    stroke="#fff"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {countrySlices(d.byCountry).map((sl, i) => (
                      <Cell key={sl.code} fill={sl.code === 'OTHER' ? DONUT_OTHER : DONUT[i]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend
                    iconType="circle"
                    wrapperStyle={{ fontSize: 11 }}
                    formatter={(v: string) => <span className="text-stone-600">{v}</span>}
                  />
                </PieChart>
              </ChartBox>
              <ChartBox
                testId="analytics-country-chart"
                label="국가별 예약 건수 (상위 10)"
                height={Math.max(120, Math.min(10, d.byCountry.length) * 28 + 40)}
              >
                <BarChart
                  layout="vertical"
                  data={d.byCountry.slice(0, 10).map((c) => ({ name: countryLabel(c.countryCode), reservations: c.reservations }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis type="number" allowDecimals={false} tick={axis} />
                  <YAxis type="category" dataKey="name" tick={axis} width={110} />
                  <Tooltip />
                  <Bar dataKey="reservations" name="예약" fill={BRAND} maxBarSize={48} isAnimationActive={false} />
                </BarChart>
              </ChartBox>
              </div>
            )}
            <Table testId="analytics-by-country" head={['국가', '예약', '인원', '점유율']}>
              {d.byCountry.map((c) => (
                <tr key={c.countryCode}>
                  <td className="py-2 pr-2 font-medium text-stone-800">
                    <span aria-hidden="true">{countryFlag(c.countryCode)}</span> {countryLabel(c.countryCode)} <span className="font-mono text-stone-400">{c.countryCode !== 'UNKNOWN' && c.countryCode}</span>
                  </td>
                  <td className="py-2 pr-2 text-right font-mono">{c.reservations}</td>
                  <td className="py-2 pr-2 text-right font-mono">{c.pax}</td>
                  <td className="py-2 text-right font-mono">{formatRate(c.share)}</td>
                </tr>
              ))}
            </Table>
          </div>
        </>
      ) : null}
    </section>
  );
}
