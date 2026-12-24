/** 자동 (system mail) / 수동 (staff template) tag: the mail template menu and the send-mail dialog share it. */
export function TemplateKindBadge({ auto }: { auto: boolean }) {
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
        auto ? 'bg-sky-50 text-sky-700' : 'bg-stone-100 text-stone-600'
      }`}
    >
      {auto ? '자동' : '수동'}
    </span>
  );
}
