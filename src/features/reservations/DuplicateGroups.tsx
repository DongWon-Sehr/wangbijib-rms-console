import type { DuplicateGroup } from '../../api/queries';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { depositLabel } from './deposit';
import { Spinner } from '../../components/ui/Spinner';

/** Legacy-style duplicate view: one card per group of upcoming bookings sharing an email or phone. */
export function DuplicateGroups({
  groups,
  loading,
  onOpen,
}: {
  groups: DuplicateGroup[];
  loading: boolean;
  onOpen: (id: string) => void;
}) {
  if (loading) return <Spinner />;
  if (!groups.length) {
    return <p className="py-12 text-center text-xs text-stone-400">다가오는 예약 중 중복 의심 그룹이 없습니다.</p>;
  }
  return (
    <div className="space-y-3" data-testid="duplicate-groups">
      {groups.map((g, gi) => {
        const emails = new Set(g.matchedEmails.map((e) => e.toLowerCase()));
        const phones = new Set(g.matchedPhones);
        const hit = 'font-bold text-purple-800';
        return (
          <div
            key={g.key}
            data-testid={`duplicate-group-${gi}`}
            className="rounded-2xl border border-purple-200 bg-white shadow-2xs"
          >
            <div className="flex flex-wrap items-center gap-1.5 border-b border-purple-100 bg-purple-50/60 px-4 py-2.5 text-xs">
              <span className="font-bold text-purple-900">
                그룹 {gi + 1} · {g.reservations.length}건
              </span>
              <span className="text-purple-700">겹치는 정보:</span>
              {g.matchedEmails.map((e) => (
                <span key={e} className="rounded bg-purple-100 px-1.5 py-0.5 font-semibold text-purple-800">
                  이메일 {e}
                </span>
              ))}
              {g.matchedPhones.map((p) => (
                <span key={p} className="rounded bg-purple-100 px-1.5 py-0.5 font-semibold text-purple-800">
                  연락처 {p}
                </span>
              ))}
            </div>
            <ul className="divide-y divide-stone-100">
              {g.reservations.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(r.id)}
                    data-testid={`duplicate-row-${r.reservationCode}`}
                    className="grid w-full gap-x-3 gap-y-0.5 px-4 py-2.5 text-left text-xs hover:bg-stone-50 md:grid-cols-[110px_120px_1fr_1.3fr_1fr_auto]"
                  >
                    <span className="font-mono font-bold text-stone-900">{r.reservationCode}</span>
                    <span className="text-stone-700">
                      {r.reservedDate} {r.slotTime}
                    </span>
                    <span className="text-stone-900">
                      <span className="font-semibold">{r.guestName}</span> · {r.pax}명 · {r.branchNameKo}
                    </span>
                    <span className={`truncate ${emails.has(r.guestEmail.toLowerCase()) ? hit : 'text-stone-600'}`}>
                      {r.guestEmail || '-'}
                    </span>
                    <span className={phones.has(r.guestPhone) ? hit : 'text-stone-600'}>{r.guestPhone || '-'}</span>
                    <span className="flex items-center gap-1.5">
                      <span className="text-stone-500">
                        {depositLabel(r.depositStatus, r.depositAmountUsd, r.depositCapturedAmountUsd)}
                      </span>
                      <StatusBadge status={r.displayStatus ?? r.status} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
