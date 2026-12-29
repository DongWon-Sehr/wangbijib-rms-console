import { useRef, useState, type ReactNode } from 'react';
import { TemplateKindBadge } from '../../components/ui/TemplateKindBadge';
import { useMailTemplates, useSystemMailTemplates, type AdminReservationDetail, type PublicBranch } from '../../api/queries';
import { confirmDialog } from '../../components/ui/ConfirmDialog';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { Select } from '../../components/ui/Select';
import { DialogButtons } from './DepositPanel';

const SYSTEM = '__BOOKING_CONFIRMED';

export type SendTemplateBody = { systemTemplate: 'BOOKING_CONFIRMED' } | { templateId: string; altBranchId?: string };

/** Manual mail: the BOOKING_CONFIRMED system mail (resend) or an active staff template, alt branch when required. */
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
  // The resend option shows the system mail's stored name, like the staff templates (fallback while loading or on error).
  const systemName = useSystemMailTemplates().data?.find((t) => t.code === 'BOOKING_CONFIRMED')?.name ?? '확정 메일 재발송';
  const [choice, setChoice] = useState(SYSTEM);
  const [altBranchId, setAltBranchId] = useState('');
  const tpl = templates.find((t) => t.id === choice);
  const altBranches = branches.filter((b) => b.id !== d.branchId);
  const needsAlt = Boolean(tpl?.requiresAltBranch);
  const valid = choice === SYSTEM || (tpl && (!needsAlt || altBranchId));

  // confirmDialog hands one shared answer to the same question asked twice, so a double click would send twice.
  const asking = useRef(false);
  async function confirmSend() {
    if (asking.current) return;
    asking.current = true;
    const recipient = `수신자: ${d.guestName} (${d.guestEmail})`;
    const altName = altBranches.find((b) => b.id === altBranchId)?.nameI18n.ko ?? '';
    const ok = await confirmDialog({
      title: '메일 발송',
      message: needsAlt
        ? `${altName.endsWith('점') ? altName : `${altName} 지점`}으로\n지점 변경 안내메일을 보내시겠습니까?\n\n` +
          `지점: ${d.branchNameKo} → ${altName}\n템플릿: ${tpl!.name}\n${recipient}`
        : `'${tpl?.name ?? systemName}' 메일을 보내시겠습니까?\n\n${recipient}`,
      confirmLabel: '발송',
    });
    asking.current = false;
    if (!ok) return;
    onSend(
      choice === SYSTEM
        ? { systemTemplate: 'BOOKING_CONFIRMED' }
        : { templateId: choice, ...(needsAlt ? { altBranchId } : {}) },
    );
  }

  return (
    <ModalFrame title="메일 발송" onClose={onClose} busy={busy} testId="send-template-dialog">
      {error}
      <p className="text-stone-600">
        수신자: <span className="font-semibold text-stone-900">{d.guestEmail}</span>
      </p>
      <Select
        value={choice}
        onChange={(v) => {
          setChoice(v);
          setAltBranchId('');
        }}
        aria-label="메일 템플릿"
        data-testid="template-select"
        options={[
          { value: SYSTEM, label: systemName },
          ...templates.map((t) => ({ value: t.id, label: t.name })),
        ]}
        renderOption={(o) => (
          <span className="flex min-w-0 items-center gap-1.5">
            <TemplateKindBadge auto={o.value === SYSTEM} />
            <span className="truncate">{o.label}</span>
          </span>
        )}
        className="w-full rounded-lg border-stone-300 bg-white px-2.5 py-2"
      />
      {templatesQ.isError && <p className="text-red-700">직원 템플릿 목록을 불러오지 못했습니다. 확정 메일 재발송만 가능합니다.</p>}
      {needsAlt && (
        <label className="block space-y-1">
          <span className="font-semibold text-stone-700">대체 지점 (필수)</span>
          <Select
            value={altBranchId}
            onChange={setAltBranchId}
            placeholder="지점 선택"
            data-testid="alt-branch-select"
            options={altBranches.map((b) => ({ value: b.id, label: b.nameI18n.ko }))}
            className="w-full rounded-lg border-stone-300 bg-white px-2.5 py-2"
          />
        </label>
      )}
      <DialogButtons
        busy={busy}
        disabled={!valid}
        onClose={onClose}
        confirmLabel="발송"
        testId="send-template-confirm"
        onConfirm={() => void confirmSend()}
      />
    </ModalFrame>
  );
}
