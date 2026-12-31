import { Check, ChevronDown, Search } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { menuMotion } from './motion';
import { useDialogLayer } from './useDialogLayer';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps {
  options: SelectOption[];
  /** Controlled value. Omit and use `defaultValue` for uncontrolled form fields read via FormData. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Shown (muted) when the value matches no option. */
  placeholder?: string;
  /** Custom content for an option row and the trigger (e.g. a colored badge). Defaults to the label. */
  renderOption?: (option: SelectOption) => ReactNode;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  'data-testid'?: string;
  /** Size/border/background of the trigger; replaces the default. */
  className?: string;
  /** A filter box at the top of the list (long lists such as country codes); matches label and value. */
  searchable?: boolean;
  searchPlaceholder?: string;
}

const GAP = 4;
const MARGIN = 8;
const MAX_LIST = 256;

/**
 * Styled single-select (APG collapsible listbox): button trigger + `role="listbox"` popover.
 * The popover is `position: fixed` from the trigger rect, so modal/drawer `overflow` never clips it;
 * it flips upward when there is more room above and is clamped into the viewport.
 */
export function Select({
  options,
  value: controlled,
  defaultValue = '',
  onChange,
  placeholder,
  renderOption,
  name,
  required,
  disabled,
  id,
  'aria-label': ariaLabel,
  'data-testid': testId,
  className = 'h-10 w-full rounded-xl border-stone-200 bg-white px-3',
  searchable = false,
  searchPlaceholder = '검색...',
}: SelectProps) {
  const [inner, setInner] = useState(defaultValue);
  const value = controlled ?? inner;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [style, setStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listMotion = useCallback((el: HTMLUListElement | null) => {
    listRef.current = el;
    const done = menuMotion(el);
    return () => {
      listRef.current = null;
      done?.();
    };
  }, []);
  const typed = useRef({ text: '', at: 0 });
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = (o: SelectOption) => !q || `${o.label} ${o.value}`.toLowerCase().includes(q);
  const hasMatch = options.some(matches);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const triggerId = id ?? `${baseId}-trigger`;
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];

  function close(refocus: boolean) {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }

  function choose(i: number) {
    const o = options[i];
    if (!o || o.disabled) return;
    close(true);
    if (o.value === value) return;
    if (controlled === undefined) setInner(o.value);
    onChange?.(o.value);
  }

  function openList() {
    if (disabled || !options.length) return;
    setQuery('');
    setActive(selectedIndex >= 0 && !options[selectedIndex]!.disabled ? selectedIndex : step(-1, 1));
    setOpen(true);
  }

  /** Next enabled index from `from` in direction `dir` (stays put at the ends). */
  function step(from: number, dir: 1 | -1) {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i]!.disabled && matches(options[i]!)) return i;
    return from;
  }

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = triggerRef.current!.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const below = vh - r.bottom - GAP - MARGIN;
      const above = r.top - GAP - MARGIN;
      const want = Math.min(MAX_LIST, listRef.current?.scrollHeight ?? MAX_LIST);
      const up = below < want && above > below;
      const width = Math.min(Math.max(r.width, 160), vw - 2 * MARGIN);
      setStyle({
        left: Math.min(Math.max(MARGIN, r.left), vw - MARGIN - width),
        width,
        maxHeight: Math.min(MAX_LIST, up ? above : below),
        ...(up ? { bottom: vh - r.top + GAP } : { top: r.bottom + GAP }),
      });
    };
    place();
    // Follow the trigger when the page/modal scrolls or the viewport resizes; ignore the list's own scroll.
    const onScroll = (e: Event) => {
      if (e.target !== listRef.current) place();
    };
    window.addEventListener('resize', place);
    document.addEventListener('scroll', onScroll, true);
    const onDown = (e: MouseEvent) => {
      // Not the root: it is a block that can be wider than the trigger, and its empty part is still "outside".
      const t = e.target as Node;
      // A press on the field's <label> is followed by a click the browser sends to the trigger, which closes the list;
      // closing here as well would make that click open it again.
      const onLabel = [...(triggerRef.current?.labels ?? [])].some((l) => l.contains(t));
      if (!onLabel && !triggerRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    (searchRef.current ?? listRef.current)?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${baseId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, baseId]);

  useDialogLayer(open, () => close(true), { trap: false });

  function onListKeyDown(e: React.KeyboardEvent) {
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive((a) => step(a, 1)),
      ArrowUp: () => setActive((a) => step(a, -1)),
      Home: () => setActive(step(-1, 1)),
      End: () => setActive(step(options.length, -1)),
      Enter: () => choose(active),
      ' ': () => choose(active),
      Tab: () => close(true),
    };
    // In the filter box a space is text and letters filter instead of jumping.
    if (searchable && e.target === searchRef.current && (e.key === ' ' || e.key.length === 1)) return;
    const fn = keys[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Type-ahead: accumulate keys typed within 500ms and jump to the first matching label.
      const now = Date.now();
      const t = typed.current;
      t.text = now - t.at > 500 ? e.key.toLowerCase() : t.text + e.key.toLowerCase();
      t.at = now;
      const hit = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(t.text));
      if (hit >= 0) setActive(hit);
    }
  }

  return (
    <div className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        id={triggerId}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        data-testid={testId}
        data-value={value}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={(e) => {
          if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault();
            openList();
          }
        }}
        className={`flex items-center justify-between gap-2 border text-left text-xs font-medium text-stone-800 outline-none transition hover:border-stone-300 focus:border-stone-500 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      >
        <span className={`min-w-0 truncate ${selected ? '' : 'text-stone-400'}`}>
          {selected ? (renderOption?.(selected) ?? selected.label) : (placeholder ?? '')}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-stone-400 transition ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {(name || required) && (
        // Carries the value into FormData and native `required` validation (hidden inputs skip both).
        <input
          tabIndex={-1}
          aria-hidden="true"
          name={name}
          required={required}
          disabled={disabled}
          value={selected ? value : ''}
          onChange={() => {}}
          onFocus={() => triggerRef.current?.focus()}
          className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
        />
      )}
      {open && (
        <ul
          ref={listMotion}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={triggerId}
          aria-activedescendant={active >= 0 ? `${baseId}-${active}` : undefined}
          onKeyDown={onListKeyDown}
          // The list sits inside callers' wrapping <label>; stop label activation from re-toggling the trigger.
          onClick={(e) => e.preventDefault()}
          data-testid={testId ? `${testId}-list` : undefined}
          style={style}
          className="motion-menu glass-popover fixed z-40 overflow-y-auto overscroll-contain rounded-xl p-1 text-xs outline-none"
        >
          {searchable && (
            <li role="none" className="sticky -top-1 z-10 -mx-1 -mt-1 mb-1 bg-(--glass-fill-thick) p-1.5 backdrop-blur">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    const next = e.target.value;
                    setQuery(next);
                    const nq = next.trim().toLowerCase();
                    setActive(options.findIndex((o) => !o.disabled && (!nq || `${o.label} ${o.value}`.toLowerCase().includes(nq))));
                  }}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  aria-controls={listId}
                  aria-activedescendant={active >= 0 ? `${baseId}-${active}` : undefined}
                  data-testid={testId ? `${testId}-search` : undefined}
                  // Same box as the branch filter search (BranchMultiSelect).
                  className="h-8 w-full rounded-lg border border-stone-200 bg-white pr-2.5 pl-8 text-xs outline-none focus:border-stone-500"
                />
              </div>
            </li>
          )}
          {searchable && !hasMatch && (
            <li role="none" className="px-2 py-2 text-stone-400">
              검색 결과가 없습니다
            </li>
          )}
          {options.map((o, i) => {
            if (!matches(o)) return null;
            const isSelected = i === selectedIndex;
            return (
              <li
                key={o.value}
                id={`${baseId}-${i}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={o.disabled || undefined}
                data-value={o.value}
                onMouseMove={() => !o.disabled && setActive(i)}
                onClick={() => choose(i)}
                className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 ${
                  o.disabled
                    ? 'cursor-not-allowed text-stone-400'
                    : `cursor-pointer ${isSelected ? 'font-semibold bg-(--select-bg) text-(--select-fg)' : 'text-stone-800'}`
                } ${i === active ? 'bg-black/5' : ''}`}
              >
                <span className="min-w-0 truncate">{renderOption?.(o) ?? o.label}</span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
