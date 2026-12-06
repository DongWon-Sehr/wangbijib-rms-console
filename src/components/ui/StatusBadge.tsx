import { STATUS_BADGE_CLASSES, STATUS_LABELS } from '../../utils/kst';

/** Reservation status pill; colors/labels come from the shared maps in utils/kst. `className` replaces the size. */
export function StatusBadge({
  status,
  className = 'px-2 text-[11px]',
  testId,
}: {
  status: string;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      data-status={status}
      className={`inline-block rounded-full border py-0.5 leading-4 font-semibold ${
        STATUS_BADGE_CLASSES[status] ?? 'border-stone-200 bg-stone-100 text-stone-700'
      } ${className}`}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
