import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { DateInput } from '../../components/ui/DateInput';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { RequiredMark } from '../../components/ui/RequiredMark';
import { getTodayKst } from '../../utils/kst';
import { DialogButtons } from '../reservations/DepositPanel';
import { apiJson } from '../settings/api';
import { SAVE_KEY } from './settlements';
import { formatKrw, monthList, type Statement } from './statements';

export type StatementAction = 'pay' | 'unpay' | 'cancel';

const COPY: Record<StatementAction, { title: string; text: string }> = {
  pay: { title: '완료', text: '정산 대금의 이체가 완료된 날짜를 입력해 주세요.' },
  unpay: { title: '완료 취소', text: '정산 완료 처리를 취소하고 확정 상태로 변경합니다.' },
  cancel: { title: '확정 취소', text: '확정된 금액과 환율을 해제하고 미확정 상태로 변경합니다. 취소 이력은 보관됩니다.' },
};
const field = 'w-full rounded-lg border border-stone-300 px-2.5 py-2';
const won = (v: number) => (v ? formatKrw(v) : '—');
const labelText = 'font-semibold text-stone-700';

/** ADMIN only (caller gates): 완료 처리, 완료 취소 or 확정 취소 of one branch, for all given months or none. */
export function StatementActionDialog({ action, statements, onClose }: { action: StatementAction; statements: Statement[]; onClose: () => void }) {
  const qc = useQueryClient();
  const today = getTodayKst();
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState('');
  const { title, text } = COPY[action];
  const reasonNeeded = action !== 'pay';
  const save = useMutation({
    ...SAVE_KEY,
    mutationFn: () =>
      apiJson(`/admin/settlements/statements/${action}`, {
        method: 'POST',
        body: JSON.stringify({ ids: statements.map((s) => s.id), ...(reasonNeeded ? { reason: note.trim() } : { paidOn, note: note.trim() || null }) }),
      }),
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'settlements'] });
      onClose();
    },
  });
  return (
    <ModalFrame title={title} onClose={onClose} busy={save.isPending} testId="statement-action-dialog">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl bg-stone-50 p-3">
        {(
          [
            ['지점', statements[0]!.branchNameKo],
            ['정산월', monthList(statements.map((s) => s.month).sort())],
            ['지점이 받을 정산액', won(statements.reduce((n, s) => n + s.payToBranchKrw, 0))],
            ['지점이 낼 수수료액', won(statements.reduce((n, s) => n + s.dueFromBranchKrw, 0))],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-stone-500">{k}</dt>
            <dd className="text-stone-900">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-stone-600">{text}</p>
      {!reasonNeeded && (
        <label className="block space-y-1">
          <span className={labelText}>정산 완료일<RequiredMark /></span>
          <DateInput value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} data-testid="statement-paid-on" className={field} />
        </label>
      )}
      <label className="block space-y-1">
        <span className={labelText}>{reasonNeeded ? <>사유<RequiredMark /></> : '메모'}</span>
        <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="statement-note" className={field} />
      </label>
      {save.error && (
        <div role="alert" data-testid="statement-error" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          {formatApiError(save.error)}
        </div>
      )}
      <DialogButtons
        busy={save.isPending}
        disabled={reasonNeeded ? !note.trim() : !paidOn}
        onClose={onClose}
        confirmLabel={title}
        testId="statement-save"
        onConfirm={() => {
          if (!qc.isMutating(SAVE_KEY)) save.mutate();
        }}
      />
    </ModalFrame>
  );
}
