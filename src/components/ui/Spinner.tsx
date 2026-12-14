import { Loader2 } from 'lucide-react';

/** The one loading indicator for anything that takes a moment: first entry, lists, tabs, embedded pages. */
export function Spinner({ label = '불러오는 중...', className = 'py-12' }: { label?: string; className?: string }) {
  return (
    <div role="status" data-testid="spinner" className={`flex flex-col items-center justify-center gap-2 text-sm text-stone-500 ${className}`}>
      <Loader2 aria-hidden className="h-6 w-6 animate-spin text-[#8B2635]" />
      <span>{label}</span>
    </div>
  );
}
