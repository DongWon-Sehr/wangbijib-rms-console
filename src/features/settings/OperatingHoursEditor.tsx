import { formatApiError } from '../../api/client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiJson } from './api';
import {
  copyDay,
  DAY_LABELS,
  normalizeHours,
  validateHours,
  WEEKDAYS,
  WEEKEND,
  type OperatingHour,
} from './operatingHours';

interface Props {
  branchId: string;
  branchName: string;
  hours: OperatingHour[] | undefined;
  canEdit: boolean;
  onResult: (msg: string | null, err: string | null) => void;
}

export function OperatingHoursEditor({ branchId, branchName, hours, canEdit, onResult }: Props) {
  const qc = useQueryClient();
  const [rows, setRows] = useState(() => normalizeHours(hours));
  const [baseDay, setBaseDay] = useState(1);
  const [saving, setSaving] = useState(false);
  const error = validateHours(rows);

  const update = (day: number, patch: Partial<OperatingHour>) =>
    setRows((prev) => prev.map((r) => (r.dayOfWeek === day ? { ...r, ...patch } : r)));

  async function save() {
    if (error) return;
    setSaving(true);
    onResult(null, null);
    try {
      await apiJson(`/admin/branches/${branchId}/operating-hours`, {
        method: 'PUT',
        body: JSON.stringify({ hours: rows }),
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'branches'] });
      onResult(`${branchName} 영업시간을 저장했습니다.`, null);
    } catch (e) {
      onResult(null, formatApiError(e));
    } finally {
      setSaving(false);
    }
  }

  const input = 'rounded-lg border border-stone-200 px-1.5 py-1 font-mono disabled:bg-stone-50 disabled:text-stone-400';

  return (
    <div className="mt-4 space-y-2 border-t border-stone-100 pt-3" data-testid={`hours-${branchId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-stone-800">요일별 영업시간 · 브레이크타임</span>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={baseDay}
              onChange={(e) => setBaseDay(Number(e.target.value))}
              aria-label="기준 요일"
              className="rounded-lg border border-stone-200 px-1.5 py-1"
            >
              {DAY_LABELS.map((l, i) => (
                <option key={l} value={i}>
                  기준: {l}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setRows((r) => copyDay(r, baseDay, [0, 1, 2, 3, 4, 5, 6]))}
              className="rounded-lg border border-stone-300 px-2 py-1 font-semibold"
            >
              전요일 동일 적용
            </button>
            <button
              type="button"
              onClick={() => setRows((r) => copyDay(copyDay(r, 1, WEEKDAYS), 6, WEEKEND))}
              title="월요일 → 월~금, 토요일 → 토·일"
              className="rounded-lg border border-stone-300 px-2 py-1 font-semibold"
            >
              평일·주말 분리
            </button>
            <button
              type="button"
              disabled={!!error || saving}
              onClick={() => void save()}
              data-testid={`save-hours-${branchId}`}
              className="rounded-lg bg-[#8B2635] px-3 py-1 font-semibold text-white disabled:opacity-50"
            >
              {saving ? '저장 중...' : '영업시간 저장'}
            </button>
          </div>
        )}
      </div>
      <p className="text-[11px] text-stone-500">
        공휴일에 일요일 영업시간을 쓰려면 '공휴일 일요일 영업시간 적용'을 켜세요. 그 밖의 명절·특수일 휴무 및
        단축 영업은 슬롯 관리 탭의 날짜 지정 오버라이드로 설정하세요.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left">
          <thead className="text-stone-500">
            <tr>
              <th className="py-1 pr-2 font-semibold">요일</th>
              <th className="py-1 pr-2 font-semibold">휴무</th>
              <th className="py-1 pr-2 font-semibold">영업 시작 ~ 종료</th>
              <th className="py-1 font-semibold">브레이크타임</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const off = !canEdit || r.isClosed;
              return (
                <tr key={r.dayOfWeek} className={r.isClosed ? 'text-stone-400' : ''}>
                  <td className="py-1 pr-2 font-bold">{DAY_LABELS[r.dayOfWeek]}</td>
                  <td className="py-1 pr-2">
                    <input
                      type="checkbox"
                      checked={r.isClosed}
                      disabled={!canEdit}
                      onChange={(e) => update(r.dayOfWeek, { isClosed: e.target.checked })}
                      aria-label={`${DAY_LABELS[r.dayOfWeek]}요일 휴무`}
                      className="h-4 w-4 accent-[#8B2635]"
                    />
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      type="time"
                      step={600}
                      value={r.openTime}
                      disabled={off}
                      onChange={(e) => update(r.dayOfWeek, { openTime: e.target.value })}
                      aria-label={`${DAY_LABELS[r.dayOfWeek]}요일 영업 시작`}
                      className={input}
                    />
                    {' ~ '}
                    <input
                      type="time"
                      step={600}
                      value={r.closeTime}
                      disabled={off}
                      onChange={(e) => update(r.dayOfWeek, { closeTime: e.target.value })}
                      aria-label={`${DAY_LABELS[r.dayOfWeek]}요일 영업 종료`}
                      className={input}
                    />
                  </td>
                  <td className="py-1">
                    <input
                      type="time"
                      step={600}
                      value={r.breakStartTime ?? ''}
                      disabled={off}
                      onChange={(e) => update(r.dayOfWeek, { breakStartTime: e.target.value || null })}
                      aria-label={`${DAY_LABELS[r.dayOfWeek]}요일 브레이크 시작`}
                      className={input}
                    />
                    {' ~ '}
                    <input
                      type="time"
                      step={600}
                      value={r.breakEndTime ?? ''}
                      disabled={off}
                      onChange={(e) => update(r.dayOfWeek, { breakEndTime: e.target.value || null })}
                      aria-label={`${DAY_LABELS[r.dayOfWeek]}요일 브레이크 종료`}
                      className={input}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canEdit && error && (
        <p role="alert" className="text-[11px] font-semibold text-rose-700" data-testid={`hours-error-${branchId}`}>
          {error}
        </p>
      )}
    </div>
  );
}
