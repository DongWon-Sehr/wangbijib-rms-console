import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { API_BASE_URL } from '../../config/env';

interface ActivityLogRow {
  id: string;
  createdAt: string;
  actorType: string;
  actorEmail: string | null;
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  targetSummary: string | null;
  details: string | null;
  status: string;
}

export function ActivityLogsPage() {
  const [actorType, setActorType] = useState('');
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ['admin', 'activity-logs', actorType, page],
    queryFn: async () => {
      const qs = new URLSearchParams({ page: String(page), pageSize: '50' });
      if (actorType) qs.set('actorType', actorType);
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

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E2DA] bg-white p-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-[#8B2635]" />
          <h1 className="text-base font-bold text-stone-900">시스템 감사 로그</h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <select
            value={actorType}
            onChange={(e) => {
              setActorType(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-stone-200 bg-white px-2.5"
          >
            <option value="">전체 주체</option>
            <option value="ADMIN">ADMIN</option>
            <option value="GUEST">GUEST</option>
            <option value="SYSTEM">SYSTEM</option>
            <option value="WEBHOOK">WEBHOOK</option>
          </select>
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#E7E2DA] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-stone-200 bg-stone-50/70 text-[11px] font-semibold text-stone-500">
            <tr>
              <th className="px-3 py-3">시각 (UTC)</th>
              <th className="px-3 py-3">주체</th>
              <th className="px-3 py-3">작업</th>
              <th className="px-3 py-3">대상</th>
              <th className="px-3 py-3">상세</th>
              <th className="px-3 py-3">결과</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {q.isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-stone-500">
                  불러오는 중...
                </td>
              </tr>
            ) : !q.data?.data.length ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-stone-500">
                  기록된 로그가 없습니다.
                </td>
              </tr>
            ) : (
              q.data.data.map((row) => (
                <tr key={row.id} className="hover:bg-stone-50">
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-stone-500">
                    {row.createdAt.replace('T', ' ').slice(0, 19)}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-stone-800">{row.actorType}</span>
                    {row.actorEmail && (
                      <div className="text-[11px] text-stone-500">{row.actorEmail}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-stone-800">
                    {row.action}
                  </td>
                  <td className="px-3 py-2.5 text-stone-700">
                    {row.targetSummary ?? row.targetId ?? row.targetType}
                  </td>
                  <td className="max-w-[240px] truncate px-3 py-2.5 text-stone-500" title={row.details ?? ''}>
                    {row.details || '-'}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        row.status === 'SUCCESS'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {q.data && q.data.meta.totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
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
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </section>
  );
}
