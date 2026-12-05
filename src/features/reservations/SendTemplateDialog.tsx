import { useState, type ReactNode } from 'react';
import { useMailTemplates, type AdminReservationDetail, type PublicBranch } from '../../api/queries';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { DialogButtons } from './DepositPanel';

const SYSTEM = '__BOOKING_CONFIRMED';

export type SendTemplateBody = { systemTemplate: 'BOOKING_CONFIRMED' } | { templateId: string; altBranchId?: string };

/** Manual mail: `확정 메일 재발송` (system template in guest locale) or an active staff template, alt branch when required. */
export function SendTemplateDialog({
  d,
  branches,
  busy,
  error,
  onClose,
  onSend,
}: {
  d: AdminReservationDetail;
  branches: PublicBranch[];
  busy: boolean;
  error: ReactNode;
  onClose: () => void;
  onSend: (body: SendTemplateBody) => void;
}) {
  const templatesQ = useMailTemplates();
  const templates = (templatesQ.data ?? []).filter((t) => t.isActive);
  const [choice, setChoice] = useState(SYSTEM);
  const [altBranchId, setAltBranchId] = useState('');
  const tpl = templates.find((t) => t.id === choice);
  const altBranches = branches.filter((b) => b.id !== d.branchId);
  const needsAlt = Boolean(tpl?.requiresAltBranch);
  const valid = choice === SYSTEM || (tpl && (!needsAlt || altBranchId));

  return (
    <ModalFrame title="메일 발송" onClose={onClose} busy={busy} testId="send-template-dialog">
      {error}
      <p className="text-stone-600">
        수신자: <span className="font-semibold text-stone-900">{d.guestEmail}</span> (고객 언어 {d.locale})
      </p>
      <select
        value={choice}
        onChange={(e) => {
          setChoice(e.target.value);
          setAltBranchId('');
        }}
        data-testid="template-select"
        className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2"
      >
        <option value={SYSTEM}>확정 메일 재발송 (자동 템플릿)</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            [{t.locale}] {t.name}
          </option>
        ))}
      </select>
      {templatesQ.isError && <p className="text-red-700">직원 템플릿 목록을 불러오지 못했습니다. 확정 메일 재발송만 가능합니다.</p>}
      {tpl && tpl.locale !== d.locale && (
        <p className="text-amber-800">선택한 템플릿 언어({tpl.locale})가 고객 언어({d.locale})와 다릅니다.</p>
      )}
      {needsAlt && (
        <label className="block space-y-1">
          <span className="font-semibold text-stone-700">대체 지점 (필수)</span>
          <select
            value={altBranchId}
            onChange={(e) => setAltBranchId(e.target.value)}
            data-testid="alt-branch-select"
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2"
          >
            <option value="">지점 선택</option>
            {altBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nameI18n.ko}
              </option>
            ))}
          </select>
        </label>
      )}
      <DialogButtons
        busy={busy}
        disabled={!valid}
        onClose={onClose}
        confirmLabel="발송"
        testId="send-template-confirm"
        onConfirm={() =>
          onSend(
            choice === SYSTEM
              ? { systemTemplate: 'BOOKING_CONFIRMED' }
              : { templateId: choice, ...(needsAlt ? { altBranchId } : {}) },
          )
        }
      />
    </ModalFrame>
  );
}
