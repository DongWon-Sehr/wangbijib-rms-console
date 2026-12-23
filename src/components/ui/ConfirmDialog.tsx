import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { useDialogLayer } from './useDialogLayer';
import { exitMotion } from './motion';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
}

interface Request extends ConfirmOptions {
  id: number;
  promise: Promise<boolean>;
  resolve: (ok: boolean) => void;
}

// Requests queue here and the single <ConfirmDialogHost /> (App root) shows them one at a time,
// so plain functions (not only components) can ask, like window.confirm did.
let queue: Request[] = [];
let nextId = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Shared replacement for window.confirm: resolves true on confirm, false on cancel/ESC/navigation. */
export function confirmDialog(options: ConfirmOptions | string): Promise<boolean> {
  const opts = typeof options === 'string' ? { message: options } : options;
  // The same question asked twice (e.g. ESC then Back on a dirty dialog) shares one dialog and answer.
  const same = queue.find((r) => r.message === opts.message);
  if (same) return same.promise;
  let resolve!: (ok: boolean) => void;
  const promise = new Promise<boolean>((r) => (resolve = r));
  queue = [...queue, { ...opts, id: ++nextId, promise, resolve }];
  emit();
  return promise;
}

/** Answers every open/queued request with false (cancel). */
function dismissAll() {
  if (queue.length === 0) return;
  const pending = queue;
  queue = [];
  emit();
  pending.forEach((r) => r.resolve(false));
}

export function ConfirmDialogHost() {
  const current = useSyncExternalStore(subscribe, () => queue[0]);
  // A question belongs to the screen it was asked on: navigating away (e.g. browser Back, which a native
  // confirm would have blocked) cancels it, and so does unmounting the host.
  const { key } = useLocation();
  useEffect(() => dismissAll, [key]);
  // Re-key per request so each one gets a fresh layer (focus capture/restore).
  return current ? <ConfirmDialogView key={current.id} req={current} /> : null;
}

function ConfirmDialogView({ req }: { req: Request }) {
  const finish = (ok: boolean) => {
    if (!queue.includes(req)) return;
    queue = queue.filter((r) => r !== req);
    emit();
    req.resolve(ok);
  };
  const ref = useDialogLayer(true, () => finish(false));
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const danger = req.tone === 'danger';
  // After the layer has recorded the trigger for focus restore. Destructive asks start on cancel (WAI-ARIA alertdialog).
  useEffect(() => (danger ? cancelRef : okRef).current?.focus(), [danger]);
  return (
    // Apple alert (HIG Alerts): centred on every size, title + message centred, two side-by-side capsule buttons;
    // a destructive action is red text on the neutral fill, the default action the prominent (wine) fill.
    <div ref={exitMotion} className="motion-backdrop fixed inset-0 z-[80] flex items-center justify-center p-6">
      <div
        ref={ref}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        data-testid="confirm-dialog"
        onKeyDown={(e) => {
          // Buttons handle Enter themselves.
          if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
            e.preventDefault();
            finish(true);
          }
        }}
        className="motion-pop glass-popover w-full max-w-[300px] rounded-[28px] p-5 text-center outline-none"
      >
        <h2 id="confirm-dialog-title" className="text-[17px] leading-[22px] font-semibold text-black">
          {req.title ?? '확인'}
        </h2>
        <p id="confirm-dialog-message" className="mt-1.5 text-[13px] leading-[18px] whitespace-pre-line text-stone-800">
          {req.message}
        </p>
        <div className="mt-5 flex gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => finish(false)}
            data-testid="confirm-dialog-cancel"
            className="min-h-11 flex-1 rounded-full bg-(--fill-3) px-4 text-[15px] font-semibold text-black hover:bg-(--fill-2)"
          >
            {req.cancelLabel ?? '취소'}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => finish(true)}
            data-testid="confirm-dialog-ok"
            className={`min-h-11 flex-1 rounded-full px-4 text-[15px] font-semibold ${
              danger ? 'bg-(--fill-3) text-[#e9152d] hover:bg-(--fill-2)' : 'bg-[#8B2635] text-white hover:bg-[#731F2B]'
            }`}
          >
            {req.confirmLabel ?? '확인'}
          </button>
        </div>
      </div>
    </div>
  );
}
