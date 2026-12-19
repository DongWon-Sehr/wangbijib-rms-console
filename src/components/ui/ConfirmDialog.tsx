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
    <div ref={exitMotion} className="motion-backdrop fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-4 sm:items-center">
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
        className="motion-pop w-full max-w-sm rounded-2xl bg-white p-5 text-sm shadow-xl outline-none"
      >
        <h2 id="confirm-dialog-title" className="font-bold text-stone-900">
          {req.title ?? '확인'}
        </h2>
        <p id="confirm-dialog-message" className="mt-2 whitespace-pre-line text-xs leading-relaxed text-stone-700">
          {req.message}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => finish(false)}
            data-testid="confirm-dialog-cancel"
            className="min-h-10 flex-1 rounded-xl border border-stone-300 px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:flex-none"
          >
            {req.cancelLabel ?? '취소'}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => finish(true)}
            data-testid="confirm-dialog-ok"
            className={`min-h-10 flex-1 rounded-xl px-4 text-xs font-semibold text-white sm:flex-none ${
              danger ? 'bg-rose-700 hover:bg-rose-800' : 'bg-[#8B2635] hover:bg-[#731F2B]'
            }`}
          >
            {req.confirmLabel ?? '확인'}
          </button>
        </div>
      </div>
    </div>
  );
}
