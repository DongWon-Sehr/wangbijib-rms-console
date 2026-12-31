import { ChevronDown, Search, Store, X } from 'lucide-react';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { menuMotion } from './motion';
import { useDialogLayer } from './useDialogLayer';

export interface MultiSelectOption {
  value: string;
  label: string;
  /** Extra text matched by the search box (e.g. English name, slug). */
  searchText?: string;
  testId?: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  /** Filter mode: `전체 ${label}` when all are selected, `${label} (n/total)` otherwise. */
  label: string;
  /**
   * Picker mode (e.g. assigning branches): an empty selection shows this text.
   * Without it the control is a list filter; map its URL param with `selectionFromParam` / `selectionToParam`.
   */
  emptyLabel?: string;
  icon?: ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
  renderOption?: (o: MultiSelectOption) => ReactNode;
  testId?: string;
  className?: string;
}

/** List filters keep "all" out of the URL (param absent) and mark "nothing selected" with this value. */
export const NONE_SELECTED = 'none';
/** URL param -> explicit selection. `toValues` maps a non-empty param (default: comma split). */
export function selectionFromParam(
  param: string | null,
  options: MultiSelectOption[],
  toValues: (param: string) => string[] = (v) => v.split(',').filter(Boolean),
): string[] {
  if (!param) return options.map((o) => o.value);
  return param === NONE_SELECTED ? [] : toValues(param);
}
/** Explicit selection -> URL param: all = null (removed), none = NONE_SELECTED. */
export function selectionToParam(next: string[], total: number): string | null {
  if (next.length >= total) return null;
  return next.length === 0 ? NONE_SELECTED : next.join(',');
}

/** Checkbox popover multi-select. */
export function MultiSelect({
  options,
  selected: selectedIds,
  onChange,
  label,
  emptyLabel,
  icon,
  searchable = false,
  searchPlaceholder = '검색...',
  renderOption,
  testId = 'multiselect',
  className = 'w-full',
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  // The panel is `position: fixed` from the trigger rect (like Select), so a modal's scroll box never clips it or grows a scrollbar.
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Stable: an inline ref would re-attach on every tick and replay the opening motion.
  const attachPanel = useCallback((el: HTMLDivElement | null) => {
    panelRef.current = el;
    const done = menuMotion(el);
    return () => {
      panelRef.current = null;
      done?.();
    };
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = containerRef.current!.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      // At least 15rem wide; anchored to the trigger's left edge, or its right edge when that would overflow.
      const width = Math.min(Math.max(r.width, 240), vw - 16);
      const left = r.left + width > vw - 8 ? r.right - width : r.left;
      const below = vh - r.bottom - 14;
      const h = panelRef.current?.offsetHeight ?? 0;
      const up = below < h && r.top - 14 > below;
      setPanelStyle({ left: Math.min(Math.max(8, left), vw - 8 - width), width, ...(up ? { bottom: vh - r.top + 6 } : { top: r.bottom + 6 }) });
    };
    place();
    // Follow the trigger when the page/modal scrolls; ignore scrolls inside the panel's own list.
    const onScroll = (e: Event) => {
      if (!panelRef.current?.contains(e.target as Node)) place();
    };
    window.addEventListener('resize', place);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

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
    if (!q) return options;
    return options.filter((o) => `${o.label} ${o.searchText ?? ''}`.toLowerCase().includes(q));
  }, [options, query]);

  const picker = emptyLabel !== undefined;
  const total = options.length;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected = total > 0 && options.every((o) => selectedSet.has(o.value));

  const summary = useMemo((): ReactNode => {
    if (picker) {
      if (selectedIds.length === 0) return emptyLabel;
      if (selectedIds.length === 1) {
        const first = options.find((o) => o.value === selectedIds[0]);
        if (first) return renderOption ? renderOption(first) : first.label;
      }
      return `${label} (${selectedIds.length}/${total})`;
    }
    return allSelected ? `전체 ${label}` : `${label} (${selectedIds.length}/${total})`;
  }, [picker, options, selectedIds, emptyLabel, label, renderOption, total]);

  const toggle = (id: string) =>
    onChange(selectedSet.has(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        data-testid={`${testId}-trigger`}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3 text-left text-xs font-medium text-stone-800 outline-none transition hover:border-stone-300 focus:border-stone-500"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {icon}
          <span className="truncate">{summary}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {picker && selectedIds.length > 0 && (
            <span
              role="button"
              tabIndex={-1}
              aria-label={`${label} 초기화`}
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
          data-testid={`${testId}-panel`}
          ref={attachPanel}
          style={panelStyle}
          className="motion-menu fixed z-40 rounded-xl glass-popover p-2"
        >
          {searchable && (
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                data-testid={`${testId}-search`}
                autoFocus
                className="h-8 w-full rounded-lg border border-stone-200 pr-2.5 pl-8 text-xs outline-none focus:border-stone-500"
              />
            </div>
          )}

          <div className="mb-1.5 border-b border-stone-100 px-1 pb-1.5 text-[11px]">
            {/* One toggle: 전체 선택 unless everything is already checked. */}
            <button
              type="button"
              onClick={() => onChange(allSelected ? [] : options.map((o) => o.value))}
              className="relative after:absolute after:-inset-x-1 after:-inset-y-3 font-semibold text-stone-700 hover:underline"
            >
              {allSelected ? '전체 선택 해제' : '전체 선택'}
            </button>
          </div>

          <ul className="max-h-56 space-y-0.5 overflow-y-auto">
            {filtered.length === 0 ? (
              <li className="py-4 text-center text-xs text-stone-400">일치하는 항목이 없습니다.</li>
            ) : (
              filtered.map((o) => (
                <li key={o.value}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-stone-50">
                    <input
                      type="checkbox"
                      checked={selectedSet.has(o.value)}
                      onChange={() => toggle(o.value)}
                      data-testid={o.testId}
                      className="h-3.5 w-3.5 accent-(--select-fg)"
                    />
                    <span className="truncate font-medium text-stone-800">{renderOption ? renderOption(o) : o.label}</span>
                  </label>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

interface BranchMultiSelectProps {
  branches: Array<{ id: string; slug: string; nameI18n: { ko: string; en: string } }>;
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  /** Picker mode: label when nothing is selected. Omit for a list filter. */
  emptyLabel?: string;
  /** Set when a page has more than one branch select. */
  testId?: string;
}

export function BranchMultiSelect({ branches, selectedIds, onChange, emptyLabel, testId = 'branch-multiselect' }: BranchMultiSelectProps) {
  const options = useMemo(
    () =>
      branches.map((b) => ({
        value: b.id,
        label: b.nameI18n.ko,
        searchText: `${b.nameI18n.en} ${b.slug}`,
        testId: `branch-opt-${b.slug}`,
      })),
    [branches],
  );
  return (
    <MultiSelect
      options={options}
      selected={selectedIds}
      onChange={onChange}
      label={emptyLabel === undefined ? '지점' : '지점 선택'}
      emptyLabel={emptyLabel}
      icon={<Store className="h-3.5 w-3.5 shrink-0 text-stone-400" aria-hidden="true" />}
      searchable
      searchPlaceholder="지점명 검색..."
      testId={testId}
    />
  );
}
