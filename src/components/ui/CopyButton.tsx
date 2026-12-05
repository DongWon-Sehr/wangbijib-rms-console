import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

/** One-click copy; shows a check after the clipboard write succeeds. */
export function CopyButton({ value, label, testId }: { value: string; label?: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={`${label ?? value} 복사`}
      aria-label={`${label ?? value} 복사`}
      data-testid={testId}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setCopied(true));
      }}
      className="inline-flex items-center gap-1 rounded border border-stone-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-600 hover:bg-stone-50"
    >
      {label && `${label}: ${value}`}
      {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
    </button>
  );
}
