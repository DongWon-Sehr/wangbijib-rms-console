import { useQuery } from '@tanstack/react-query';
import { BarChart3, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { API_BASE_URL } from '../../config/env';
import type { AdminMe } from '../../api/queries';
import { addDaysYmd, getTodayKst } from '../../utils/kst';

interface AnalyticsData {
  summary: {
    totalReservations: number;
    confirmedCount: number;
    cancelledCount: number;
    noShowCount: number;
    totalPax: number;
    depositAuthorizedUsd: number;
    depositCapturedUsd: number;
    depositNetSettlementUsd: number;
  };
  byBranch: Array<{ branchId: string; branchNameKo: string; count: number; pax: number }>;
  byCountry: Array<{ countryCode: string; count: number }>;
}

export function AnalyticsPage({ me: _me }: { me: AdminMe }) {
  const today = getTodayKst();
  const [dateFrom, setDateFrom] = useState(() => addDaysYmd(today, -30));
  const [dateTo, setDateTo] = useState(today);

  const q = useQuery({
    queryKey: ['admin', 'analytics', dateFrom, dateTo],
    queryFn: async () => {
      const res = await fetch(
        `${API_BASE_URL}/admin/analytics?dateFrom=${dateFrom}&dateTo=${dateTo}`,
        { credentials: 'include' },
      );
      if (!res.ok) throw new Error('통계 조회에 실패했습니다.');
      return ((await res.json()) as { data: AnalyticsData }).data;
    },
  });

  const s = q.data?.summary;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E2DA] bg-white p-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[#8B2635]" />
          <h1 className="text-base font-bold text-stone-900">예약 · 보증금 통계</h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 rounded-lg border border-stone-200 px-2.5"
          />
          <span className="text-stone-400">~</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 rounded-lg border border-stone-200 px-2.5"
          />
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {q.isLoading ? (
        <div className="rounded-2xl border border-[#E7E2DA] bg-white p-8 text-center text-sm text-stone-500">
          통계를 집계하고 있습니다...
        </div>
      ) : q.data && s ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['총 예약', `${s.totalReservations}건`],
              ['확정 / 취소 / 노쇼', `${s.confirmedCount} / ${s.cancelledCount} / ${s.noShowCount}`],
              ['총 예약 인원', `${s.totalPax}명`],
              ['활성 가승인액', `$${s.depositAuthorizedUsd.toFixed(2)}`],
              ['순매입액 (위약금)', `$${s.depositCapturedUsd.toFixed(2)}`],
              ['지점 정산 기준액', `$${s.depositNetSettlementUsd.toFixed(2)}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
                <div className="text-xs text-stone-500">{label}</div>
                <div className="mt-1 font-mono text-lg font-bold text-stone-900">{value}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <h2 className="mb-3 text-sm font-bold text-stone-900">지점별 예약 현황</h2>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 text-stone-500">
                  <tr>
                    <th className="py-2">지점</th>
                    <th className="py-2 text-right">예약 건수</th>
                    <th className="py-2 text-right">총 인원</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {q.data.byBranch.map((b) => (
                    <tr key={b.branchId}>
                      <td className="py-2 font-medium text-stone-800">{b.branchNameKo}</td>
                      <td className="py-2 text-right font-mono">{b.count}</td>
                      <td className="py-2 text-right font-mono">{b.pax}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <h2 className="mb-3 text-sm font-bold text-stone-900">고객 국가별 분포</h2>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 text-stone-500">
                  <tr>
                    <th className="py-2">국가 코드</th>
                    <th className="py-2 text-right">예약 건수</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {q.data.byCountry.map((c) => (
                    <tr key={c.countryCode}>
                      <td className="py-2 font-mono font-medium text-stone-800">{c.countryCode}</td>
                      <td className="py-2 text-right font-mono">{c.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
