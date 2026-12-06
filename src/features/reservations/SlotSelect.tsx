import { useEffectiveSlots } from '../../api/queries';
import { Select } from '../../components/ui/Select';

/**
 * Time picker from `/admin/slots/effective`: `HH:mm (잔여 n)`, full slots `(마감)` selectable only with overbooking.
 * Falls back to a free HH:MM input when the branch/date has no slot list (or it failed to load).
 */
export function SlotSelect({
  branchId,
  date,
  value,
  onChange,
  allowFull,
  testId,
  className = 'w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 font-mono',
}: {
  branchId: string;
  date: string;
  value: string;
  onChange: (v: string) => void;
  allowFull: boolean;
  testId?: string;
  className?: string;
}) {
  const q = useEffectiveSlots(branchId, date);
  const slots = q.data ?? [];
  if (!slots.length) {
    return (
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        pattern="\d{2}:\d{2}"
        placeholder={q.isLoading ? '불러오는 중...' : 'HH:MM'}
        data-testid={testId}
        className={className}
        required
      />
    );
  }
  const known = slots.some((s) => s.slotTime === value);
  const options = slots.map((s) => {
    const left = s.effectiveCapacity - s.bookedTeams;
    const full = left <= 0;
    return {
      value: s.slotTime,
      label: `${s.slotTime} ${s.effectiveCapacity === 0 ? '(운영 안 함)' : full ? '(마감)' : `(잔여 ${left})`}`,
      disabled: full && !allowFull && s.slotTime !== value,
    };
  });
  // A stored time outside the slot list stays visible/selected; empty shows the placeholder (required blocks submit).
  if (!known && value) options.unshift({ value, label: value, disabled: false });
  return (
    <Select
      value={value}
      onChange={onChange}
      options={options}
      placeholder="시간 선택"
      data-testid={testId}
      className={className}
      required
    />
  );
}
