import { DAY_LABELS, validateHours, type OperatingHour } from './operatingHours';

interface Props {
  branchId: string;
  /** Always 7 rows; the branch form owns them and saves them with its single [저장]. */
  rows: OperatingHour[];
  canEdit: boolean;
  onChange: (rows: OperatingHour[]) => void;
}

export function OperatingHoursEditor({ branchId, rows, canEdit, onChange }: Props) {
  const error = validateHours(rows);

  const update = (day: number, patch: Partial<OperatingHour>) =>
    onChange(rows.map((r) => (r.dayOfWeek === day ? { ...r, ...patch } : r)));

  const input = 'rounded-lg border border-stone-200 px-1.5 py-1 font-mono disabled:bg-stone-50 disabled:text-stone-400';

  return (
    <div className="mt-4 space-y-2 border-t border-stone-100 pt-3" data-testid={`hours-${branchId}`}>
      <span className="font-bold text-stone-800">요일별 영업시간 · 브레이크타임</span>
      <p className="text-[11px] text-stone-500">
        공휴일은 일요일 영업시간을 따릅니다. 다르게 운영하려면 슬롯 관리 탭의 임시 지정으로 설정하세요.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left">
          <thead className="text-stone-500">
            <tr>
              <th className="py-1 pr-2 font-semibold whitespace-nowrap">요일</th>
              <th className="py-1 pr-2 font-semibold whitespace-nowrap">휴무</th>
              <th className="py-1 pr-2 font-semibold whitespace-nowrap">영업 시작 ~ 종료</th>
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
                      className="h-4 w-4 accent-(--select-fg)"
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
