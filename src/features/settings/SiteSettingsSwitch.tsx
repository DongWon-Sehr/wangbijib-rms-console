import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { apiJson } from './api';

type SiteSettings = { allLocationsMap: boolean };
const KEY = ['public', 'site-settings'];
// The map's pins are numbered by hand, so they must follow the admin branch order.
export const BRANCH_MAP_EDIT_URL = 'https://www.google.com/maps/d/edit?mid=1vjNaSvfDteXNHsUTlmXeglI28ymmclg';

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
    <div data-testid="site-settings" className="flex flex-wrap items-center gap-3 rounded-2xl border border-(--separator) bg-white p-4 text-xs">
      <span className="text-sm font-bold text-stone-900">전 지점 지도</span>

      <span className="flex-1 text-stone-500">예약 사이트 지점 선택 화면에 모든 지점을 한 지도에 모아 보여 줍니다. 모든 지점에 공통으로 적용됩니다.</span>
      <a
        href={BRANCH_MAP_EDIT_URL}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="branch-map-link"
        className="relative font-semibold text-stone-700 underline underline-offset-2 after:absolute after:-inset-y-3 after:inset-x-0 hover:text-stone-900"
      >
        구글맵 커스텀 지도 편집 (예약 사이트 지점 핀 번호) ↗
      </a>
      {/* Switch on the right (HIG Toggles); the small text beside it names the state. */}
      <label className="inline-flex items-center gap-2">
        <span data-testid="all-locations-map-state" className="font-semibold text-stone-600">
          {on ? '표시 중' : '꺼짐'}
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          aria-label="전 지점 지도"
          data-testid="all-locations-map-toggle"
          checked={on}
          disabled={busy || !q.data}
          onChange={() => void toggle()}
        />
      </label>
    </div>
  );
}
