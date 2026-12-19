import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useDialogLayer } from './useDialogLayer';
import { exitMotion } from './motion';

/** Centered modal shell on the shared ESC/focus layer. ESC/X are ignored while `busy`. */
export function ModalFrame({
  title,
  onClose,
  busy = false,
  testId,
  children,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  testId: string;
  children: ReactNode;
}) {
  const ref = useDialogLayer(true, () => {
    if (!busy) onClose();
  });
  return (
    <div ref={exitMotion} className="motion-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${testId}-title`}
        data-testid={testId}
        className="motion-pop flex max-h-full w-full max-w-md flex-col rounded-2xl bg-white text-xs shadow-xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id={`${testId}-title`} className="text-sm font-bold text-stone-900">
            {title}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </div>
  );
}
