import { useState } from 'react';
import { useMailTemplates, useSystemMailTemplates } from '../../api/queries';
import { DetailDialog, recordRows } from '../../components/ui/DetailDialog';
import { toKstDateTime } from '../../utils/kst';

type LogRecord = Record<string, unknown>;
interface Entry {
  kind: 'mail' | 'telegram';
  log: LogRecord;
}

const RECENT = 5;

const LABELS: Record<string, string> = {
  id: 'ID',
  status: '상태',
  systemTemplateCode: '시스템 템플릿',
  altBranchId: '대체 지점 ID',
  templateId: '수동 템플릿 ID',
  recipientEmail: '수신자',
  subject: '제목',
  provider: '발송 업체',
  providerMessageId: '업체 메시지 ID',
  errorMessage: '오류 / 응답',
  sentAt: '발송 시각',
  bouncedAt: '반송 시각',
  createdAt: '기록 시각',
  targetType: '채널',
  eventType: '이벤트',
};

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
// Logs keep only templateId / systemTemplateCode: the name comes from the template lists (both readable by VIEWER).
// A deleted custom template reads as 수동 메일; an unknown system code is shown raw.
const mailName = (log: LogRecord, names: Map<string, string>) =>
  names.get(str(log.templateId)) ?? names.get(str(log.systemTemplateCode)) ?? (str(log.systemTemplateCode) || '수동 메일');

/**
 * Email + Telegram send history, newest first. With `detail` (super admin) each entry opens the full record;
 * without it rows are plain text (non-super admins get summary fields only).
 */
export function NotificationLogTimeline({
  emailLogs,
  telegramLogs,
  branches = [],
  detail = true,
}: {
  emailLogs: LogRecord[];
  telegramLogs: LogRecord[];
  /** Branch list the drawer already has (the same one the send dialog offers): names the offered branch. */
  branches?: Array<{ id: string; nameI18n: { ko: string } }>;
  detail?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const hasMail = emailLogs.length > 0;
  const custom = useMailTemplates(hasMail).data ?? [];
  const system = useSystemMailTemplates(hasMail).data ?? [];
  const names = new Map<string, string>([
    ...custom.map((t) => [t.id, t.name] as [string, string]),
    ...system.flatMap((t) => [[t.id, t.name], [t.code, t.name]] as Array<[string, string]>),
  ]);
  const altName = (log: LogRecord) => branches.find((b) => b.id === log.altBranchId)?.nameI18n.ko;
  const [open, setOpen] = useState<Entry | null>(null);

  const entries: Entry[] = [
    ...emailLogs.map((log) => ({ kind: 'mail' as const, log })),
    ...telegramLogs.map((log) => ({ kind: 'telegram' as const, log })),
  ].sort((a, b) => str(b.log.createdAt).localeCompare(str(a.log.createdAt)));
  // The non-super-admin view already says so in its 최근 메일 발송 row.
  if (entries.length === 0)
    return detail ? (
      <p className="border-t border-stone-100 pt-2 text-[11px] text-stone-400" data-testid="notification-log-empty">
        발송 내역 없음
      </p>
    ) : null;
  const visible = showAll ? entries : entries.slice(0, RECENT);

  return (
    <div className="space-y-1 border-t border-stone-100 pt-2 text-[11px] text-stone-600" data-testid="notification-log-timeline">
      {visible.map((e, i) => {
        const content = (
          <>
            <span className="min-w-0 break-words">
              <span className="font-mono text-stone-400">{toKstDateTime(str(e.log.createdAt)).slice(0, 16)} </span>
              {e.kind === 'mail'
                ? `[메일] ${mailName(e.log, names)}${altName(e.log) ? ` (대체 지점: ${altName(e.log)})` : ''}${e.log.recipientEmail ? ` → ${str(e.log.recipientEmail)}` : ''}`
                : `[TG:${str(e.log.targetType)}] ${str(e.log.eventType)}`}
              {e.log.errorMessage ? <span data-testid="timeline-error" title={str(e.log.errorMessage)} className="line-clamp-3 text-rose-700 [overflow-wrap:anywhere]">{str(e.log.errorMessage)}</span> : null}
            </span>
            <span className="shrink-0 font-semibold">{str(e.log.status)}</span>
          </>
        );
        const cls = 'flex w-full items-start justify-between gap-2 rounded px-1 py-0.5 text-left';
        return detail ? (
          <button
            key={str(e.log.id) || i}
            type="button"
            onClick={() => setOpen(e)}
            data-testid="notification-log-item"
            className={`${cls} hover:bg-stone-50`}
          >
            {content}
          </button>
        ) : (
          <div key={str(e.log.id) || i} data-testid="notification-log-item" className={cls}>
            {content}
          </div>
        );
      })}
      {entries.length > RECENT && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          data-testid="notification-log-toggle"
          className="px-1 font-semibold text-stone-700 underline"
        >
          {showAll ? '최근만 보기' : `전체 보기 (${entries.length})`}
        </button>
      )}
      {open && (
        <DetailDialog
          title={open.kind === 'mail' ? '이메일 발송 기록' : '텔레그램 발송 기록'}
          rows={recordRows(open.log, LABELS)}
          raw={open.log}
          onClose={() => setOpen(null)}
          testId="notification-log-detail"
        />
      )}
    </div>
  );
}
