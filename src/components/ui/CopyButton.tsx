import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { copyText } from '../../utils/clipboard';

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
        void copyText(value).then(setCopied);
      }}
      className="relative inline-flex items-center gap-1 rounded after:absolute after:-inset-2.5 border border-stone-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-600 hover:bg-stone-50"
    >
      {label && `${label}: ${value}`}
      {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
    </button>
  );
}
