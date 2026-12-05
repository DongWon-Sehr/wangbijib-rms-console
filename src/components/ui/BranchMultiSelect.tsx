import { ChevronDown, Search, Store, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDialogLayer } from './useDialogLayer';

interface BranchMultiSelectProps {
  branches: Array<{ id: string; slug: string; nameI18n: { ko: string; en: string } }>;
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  /** Label when nothing is selected. Default treats "none" as "all" (list filters). */
  emptyLabel?: string;
}

export function BranchMultiSelect({
  branches,
  selectedIds,
  onChange,
  emptyLabel,
}: BranchMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  useDialogLayer(open, () => setOpen(false), { trap: false });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return branches;
    return branches.filter(
      (b) =>
        b.nameI18n.ko.toLowerCase().includes(q) ||
        b.nameI18n.en.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q),
    );
  }, [branches, query]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const summaryLabel = useMemo(() => {
    const total = branches.length;
    if (selectedIds.length === 0 && emptyLabel) return emptyLabel;
    if (selectedIds.length === 0 || selectedIds.length === total) {
      return `지점 선택 (${total}/${total})`;
    }
    if (selectedIds.length === 1) {
      const first = branches.find((b) => b.id === selectedIds[0]);
      return first?.nameI18n.ko ?? `지점 선택 (1/${total})`;
    }
    return `지점 선택 (${selectedIds.length}/${total})`;
  }, [branches, selectedIds, emptyLabel]);

  function toggle(id: string) {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        data-testid="branch-multiselect-trigger"
        className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3 text-left text-xs font-medium text-stone-800 outline-none transition hover:border-stone-300 focus:border-[#8B2635]"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Store className="h-3.5 w-3.5 shrink-0 text-stone-400" aria-hidden="true" />
          <span className="truncate">{summaryLabel}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {selectedIds.length > 0 && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="지점 선택 초기화"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
              className="rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown className="h-4 w-4 text-stone-400" aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div
          data-testid="branch-multiselect-panel"
          className="absolute right-0 left-0 z-40 mt-1.5 min-w-[240px] rounded-xl border border-stone-200 bg-white p-2 shadow-lg"
        >
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="지점명 검색..."
              data-testid="branch-multiselect-search"
              autoFocus
              className="h-8 w-full rounded-lg border border-stone-200 pr-2.5 pl-8 text-xs outline-none focus:border-[#8B2635]"
            />
          </div>

          <div className="mb-1.5 flex items-center justify-between border-b border-stone-100 px-1 pb-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onChange(branches.map((b) => b.id))}
              className="font-semibold text-[#8B2635] hover:underline"
            >
              전체 선택
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="font-medium text-stone-500 hover:text-stone-800 hover:underline"
            >
              선택 해제
            </button>
          </div>

          <ul className="max-h-56 space-y-0.5 overflow-y-auto">
            {filtered.length === 0 ? (
              <li className="py-4 text-center text-xs text-stone-400">일치하는 지점이 없습니다.</li>
            ) : (
              filtered.map((b) => {
                const checked = selectedSet.has(b.id);
                return (
                  <li key={b.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-stone-50">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(b.id)}
                        data-testid={`branch-opt-${b.slug}`}
                        className="h-3.5 w-3.5 accent-[#8B2635]"
                      />
                      <span className="truncate font-medium text-stone-800">{b.nameI18n.ko}</span>
                    </label>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
