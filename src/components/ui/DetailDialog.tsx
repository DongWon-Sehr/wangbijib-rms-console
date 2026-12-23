import { Check, Copy, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useDialogLayer } from './useDialogLayer';
import { exitMotion } from './motion';
import { copyText } from '../../utils/clipboard';

export interface DetailRow {
  label: string;
  value: ReactNode;
}

/** Shows a full log/record: every value wraps (never truncated) and the raw JSON is scrollable. */
export function DetailDialog({
  title,
  rows,
  raw,
  onClose,
  testId = 'detail-dialog',
}: {
  title: string;
  rows: DetailRow[];
  raw: unknown;
  onClose: () => void;
  testId?: string;
}) {
  const ref = useDialogLayer(true, onClose);
  const [copied, setCopied] = useState(false);
  const json = JSON.stringify(raw, null, 2);

  return (
    <div ref={exitMotion} className="motion-backdrop sheet-backdrop fixed inset-0 z-[55] flex items-center justify-center bg-black/35 p-4">
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${testId}-title`}
        data-testid={testId}
        className="motion-pop sheet flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white text-xs shadow-xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id={`${testId}-title`} className="text-sm font-bold text-stone-900">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="rounded-full p-2.5 text-stone-500 hover:bg-black/5 sm:p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5">
          <dl className="grid grid-cols-[minmax(90px,auto)_1fr] gap-x-4 gap-y-2">
            {rows.map((r) => (
              <div key={r.label} className="contents">
                <dt className="font-semibold text-stone-500">{r.label}</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words text-stone-900 [overflow-wrap:anywhere]">
                  {r.value ?? '-'}
                </dd>
              </div>
            ))}
          </dl>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-stone-500">원본 JSON</span>
              <button
                type="button"
                onClick={() => {
                  void copyText(json).then((ok) => {
                    if (!ok) return;
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 font-semibold text-stone-600 hover:bg-stone-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? '복사됨' : 'JSON 복사'}
              </button>
            </div>
            <pre
              data-testid={`${testId}-json`}
              className="max-h-72 overflow-auto rounded-lg bg-stone-900 p-3 font-mono text-[11px] leading-relaxed whitespace-pre text-stone-100"
            >
              {json}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Generic rows for an API record: every field, objects pretty-printed. */
export function recordRows(record: Record<string, unknown>, labels: Record<string, string> = {}): DetailRow[] {
  return Object.entries(record).map(([key, v]) => ({
    label: labels[key] ?? key,
    value: v === null || v === undefined || v === '' ? '-' : typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v),
  }));
}
