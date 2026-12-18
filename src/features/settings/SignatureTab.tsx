import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { formatApiError } from '../../api/client';
import { API_BASE_URL } from '../../config/env';
import type { AdminMe } from '../../api/queries';
import type { RichHtmlEditorHandle } from '../../components/ui/RichHtmlEditor';
import { Spinner } from '../../components/ui/Spinner';
import { apiJson } from './api';
import { TEMPLATE_VARIABLES } from './MailTemplatesTab';

const RichHtmlEditor = lazy(() => import('../../components/ui/RichHtmlEditor').then((m) => ({ default: m.RichHtmlEditor })));

/** Shared mail signature (`[[signature]]` in templates): `GET`/`PUT /admin/mail-signature`. */
export interface MailSignature {
  bodyHtml: string;
  updatedAt: string | null;
}
const KEY = ['admin', 'ops', 'mail-signature'];
// The API inlines the signature before variables render, so any per-mail variable works in it
// (not the server-computed paragraphs, and not [[signature]] itself).
const SIGNATURE_VARS = TEMPLATE_VARIABLES.filter((g) => g.group !== '계산 문단' && g.group !== '서명').flatMap((g) => g.vars);

// The API stores its own asset images as relative `/api/v1/assets/...` (it makes them absolute per environment when
// sending). The console runs on another origin, so show them from the API host and store them relative again.
const ASSET = '/api/v1/assets/';
const API_ORIGIN = new URL(API_BASE_URL).origin;
export const toDisplayHtml = (html: string) => html.replace(/(\ssrc=["'])\/api\/v1\/assets\//gi, `$1${API_ORIGIN}${ASSET}`);
export const toStoredHtml = (html: string) => html.split(`${API_ORIGIN}${ASSET}`).join(ASSET);

interface Props {
  me: AdminMe;
  onDirtyChange: (dirty: boolean) => void;
  onResult: (msg: string | null, err: string | null) => void;
}

/** 시스템 설정 › 서명 관리: one signature for every mail, same editor and server sanitising as mail templates. */
export function SignatureTab({ me, onDirtyChange, onResult }: Props) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => apiJson<MailSignature>('/admin/mail-signature') });
  const canEdit = me.role === 'ADMIN';
  const editorRef = useRef<RichHtmlEditorHandle>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = toDisplayHtml(q.data?.bodyHtml ?? '');
  const value = draft ?? saved;
  const dirty = draft !== null && draft !== saved;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const bodyHtml = editorRef.current?.getValue() ?? value;
    setSaving(true);
    onResult(null, null);
    try {
      const next = await apiJson<MailSignature>('/admin/mail-signature', { method: 'PUT', body: JSON.stringify({ bodyHtml: toStoredHtml(bodyHtml) }) });
      qc.setQueryData(KEY, next);
      setDraft(null);
      onResult('서명을 저장했습니다. 이후 발송되는 모든 메일의 [[signature]] 에 적용됩니다.', null);
    } catch (err) {
      onResult(null, formatApiError(err));
    } finally {
      setSaving(false);
    }
  }

  if (q.isLoading) return <Spinner label="서명을 불러오는 중..." />;
  if (q.error) return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">{formatApiError(q.error)}</p>;

  return (
    <div className="grid gap-4 text-xs lg:grid-cols-2" data-testid="signature-tab">
      <form onSubmit={(e) => void save(e)} className="space-y-3 rounded-2xl border border-[#E7E2DA] bg-white p-4">
        <div>
          <p className="text-sm font-bold text-stone-900">메일 서명</p>
          <p className="text-stone-500">
            모든 메일 템플릿에서 <code className="font-mono">[[signature]]</code> 변수로 넣는 공통 서명입니다. 로고 등 이미지는 API 에셋 주소를
            씁니다.{!canEdit && ' (읽기 전용 — ADMIN 만 수정)'}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-1" aria-label="서명 변수">
            {SIGNATURE_VARS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                title={label}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editorRef.current?.insertVariable(key)}
                data-testid={`signature-var-${key}`}
                className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-mono text-[11px] text-stone-700 hover:bg-white"
              >
                {/* English key; Korean only on hover (mail template convention). */}
                {key}
              </button>
            ))}
          </div>
        )}
        <Suspense fallback={<Spinner label="편집기를 불러오는 중..." className="rounded-lg border border-stone-200 py-10" />}>
          <RichHtmlEditor ref={editorRef} readOnly={!canEdit} value={value} onChange={setDraft} placeholder="서명을 입력하세요." />
        </Suspense>
        <p className="text-stone-500">&lt;script&gt; 등은 저장 시 제거됩니다.</p>
        {canEdit && (
          <div className="flex justify-end gap-2">
            {dirty && (
              <button
                type="button"
                onClick={() => setDraft(saved)}
                className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
              >
                되돌리기
              </button>
            )}
            <button
              type="submit"
              disabled={!dirty || saving}
              data-testid="signature-save"
              className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              {saving ? '저장 중...' : '저장'}
            </button>
          </div>
        )}
      </form>
      <div className="space-y-2 rounded-2xl border border-[#E7E2DA] bg-white p-4">
        <p className="font-bold text-stone-900">미리보기</p>
        {/* Empty sandbox: the draft renders without scripts, forms or same-origin access (server sanitises on save). */}
        <iframe
          title="서명 미리보기"
          sandbox=""
          srcDoc={value}
          data-testid="signature-preview-frame"
          className="h-72 w-full rounded-lg border border-stone-200 bg-white"
        />
      </div>
    </div>
  );
}
