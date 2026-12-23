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
    // HIG Sheets: iOS bottom sheet on phones (index.css .sheet: grabber, spring rise), a centred sheet elsewhere.
    // No backdrop-filter on the sheet itself: it would become the containing block of the fixed Select lists inside.
    // Title centred, close as a round neutral button (iOS 26 sheet toolbar), no divider: content scrolls under the edge.
    <div ref={exitMotion} className="motion-backdrop sheet-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${testId}-title`}
        data-testid={testId}
        className="motion-pop sheet flex max-h-full w-full max-w-md flex-col rounded-[26px] bg-white text-[13px] outline-none"
      >
        <div className="relative flex min-h-14 items-center justify-center px-14 pt-1">
          <h2 id={`${testId}-title`} className="text-center text-[17px] leading-[22px] font-semibold text-black sm:text-[15px] sm:leading-5">
            {title}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="닫기"
            className="absolute top-1/2 right-2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full before:absolute before:h-[30px] before:w-[30px] before:rounded-full before:bg-(--fill-3) sm:right-3"
          >
            <X className="relative h-4 w-4 text-stone-600" strokeWidth={2.5} />
          </button>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
      </div>
    </div>
  );
}
