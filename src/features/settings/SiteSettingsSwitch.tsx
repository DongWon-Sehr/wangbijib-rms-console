import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { apiJson } from './api';

type SiteSettings = { allLocationsMap: boolean };
const KEY = ['public', 'site-settings'];

/** Booking-site display switch: the all-branches map under the Step 1 branch list (ADMIN only). */
export function SiteSettingsSwitch({ onResult }: { onResult: (msg: string | null, err: string | null) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => apiJson<SiteSettings>('/public/site-settings') });
  const [busy, setBusy] = useState(false);
  const on = q.data?.allLocationsMap ?? false;

  async function toggle() {
    setBusy(true);
    onResult(null, null);
    try {
      await apiJson('/admin/site-settings', { method: 'PATCH', body: JSON.stringify({ allLocationsMap: !on }) });
      await qc.invalidateQueries({ queryKey: KEY });
      onResult(on ? '예약 사이트의 전 지점 지도를 껐습니다.' : '예약 사이트의 전 지점 지도를 켰습니다.', null);
    } catch (e) {
      onResult(null, formatApiError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="site-settings" className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs">
      <span className="text-sm font-bold text-stone-900">전 지점 지도</span>
      <span
        data-testid="all-locations-map-state"
        className={`rounded-full px-2 py-0.5 font-semibold ${on ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}
      >
        {on ? '표시 중' : '꺼짐'}
      </span>
      <span className="flex-1 text-stone-500">예약 사이트 지점 선택 화면에 모든 지점을 한 지도에 모아 보여 줍니다. 모든 지점에 공통으로 적용됩니다.</span>
      <button
        type="button"
        data-testid="all-locations-map-toggle"
        disabled={busy || !q.data}
        onClick={() => void toggle()}
        className={`min-w-20 rounded-lg px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
          on ? 'border border-stone-300 text-stone-700' : 'bg-[#8B2635] text-white'
        }`}
      >
        {on ? '끄기' : '켜기'}
      </button>
    </div>
  );
}
