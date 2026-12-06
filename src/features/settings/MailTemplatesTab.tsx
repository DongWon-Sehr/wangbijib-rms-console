import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { formatApiError } from '../../api/client';
import type { AdminMe } from '../../api/queries';
import { ModalFrame } from '../../components/ui/ModalFrame';
import type { MailPreset, RichHtmlEditorHandle } from '../../components/ui/RichHtmlEditor';
import { TokenInput, type TokenInputHandle } from '../../components/ui/TokenInput';
import { confirmDiscard } from '../../components/ui/useUnsavedChangesGuard';
import { useCan } from '../auth/useCan';
import { apiJson } from './api';

// Jodit is large: load it only when the mail tab opens.
const RichHtmlEditor = lazy(() => import('../../components/ui/RichHtmlEditor').then((m) => ({ default: m.RichHtmlEditor })));

export interface MailTemplate {
  id: string;
  name: string;
  subject: string;
  bodyHtml?: string;
  requiresAltBranch: boolean;
  isActive: boolean;
}

export interface SystemMailTemplate {
  code: string;
  id: string;
  name: string;
  description: string;
  subject: string;
  bodyHtml: string;
  updatedAt: string;
  variables: string[];
}

// Mirrors the API renderVariables map (notifications/templates.ts).
export const TEMPLATE_VARIABLES: Array<{ group: string; vars: Array<[key: string, label: string]> }> = [
  {
    group: '고객 · 예약',
    vars: [
      ['customer_name', '고객명'],
      ['pax', '인원'],
      ['reservation_code', '예약번호'],
      ['reservation_date', '방문일'],
      ['reservation_time', '방문 시간'],
      ['notes', '고객 요청사항'],
      ['manage_url', '예약 관리 링크'],
    ],
  },
  {
    group: '지점',
    vars: [
      ['branch_name_en', '지점명(영문)'],
      ['branch_name_ko', '지점명(한글)'],
      ['branch_address', '주소'],
      ['branch_google_link', '구글 지도'],
    ],
  },
  {
    group: '보증금',
    vars: [
      ['deposit_amount', '보증금'],
      ['deposit_status', '보증금 상태'],
      ['penalty_rate', '위약 비율'],
      ['penalty_amount', '위약금'],
      ['release_amount', '해제 금액'],
    ],
  },
  {
    group: '대체 지점',
    vars: [
      ['alt_branch_name_en', '대체 지점명'],
      ['alt_branch_address', '대체 지점 주소'],
      ['alt_branch_google_link', '대체 지점 지도'],
    ],
  },
  { group: '발송 시 입력', vars: [['custom_note', '직원 메모']] },
  {
    group: '계산 문단',
    vars: [['deposit_notice', '보증금 안내 문단']],
  },
];
// Paragraphs the server computes per mail: only offered where the system template lists them, and never in subjects.
const COMPUTED_VARS = new Set(['deposit_notice']);
// Old block tokens still rendered by the server for existing templates; the toolbar 블록 presets replace them.
const LEGACY_BLOCK_VARS = new Set(['reservation_details', 'manage_button']);

/** Variable groups limited to `allowed` (system template) or the manual-template set; unknown keys go to 기타. */
function variableGroups(allowed?: string[]) {
  const ok = (key: string) => (allowed ? allowed.includes(key) : !COMPUTED_VARS.has(key));
  const groups = TEMPLATE_VARIABLES.map((g) => ({ ...g, vars: g.vars.filter(([key]) => ok(key)) }));
  const known = new Set(TEMPLATE_VARIABLES.flatMap((g) => g.vars.map(([key]) => key)));
  const extra = (allowed ?? []).filter((key) => !known.has(key) && !LEGACY_BLOCK_VARS.has(key));
  if (extra.length) groups.push({ group: '기타', vars: extra.map((key) => [key, key]) });
  return groups.filter((g) => g.vars.length);
}

const EMPTY = { name: '', subject: '', bodyHtml: '', requiresAltBranch: false, isActive: true };
type Draft = typeof EMPTY;
const NEW = 'new';
const SYS = 'sys:'; // selection ids of system templates are `sys:<code>`
const usesAltBranch = (d: Pick<Draft, 'subject' | 'bodyHtml'>) => /\[\[alt_/.test(d.subject + d.bodyHtml);

interface Props {
  me: AdminMe;
  onResult: (msg: string | null, err: string | null) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function MailTemplatesTab({ me, onResult, onDirtyChange }: Props) {
  const can = useCan(me);
  const canEditCustom = can.isManagerOrAbove;
  const qc = useQueryClient();
  const templatesQ = useQuery({
    queryKey: ['admin', 'ops', 'templates'],
    queryFn: () => apiJson<MailTemplate[]>('/admin/mail-templates'),
  });
  const templates = templatesQ.data ?? [];
  const systemQ = useQuery({
    queryKey: ['admin', 'ops', 'system-templates'],
    queryFn: () => apiJson<SystemMailTemplate[]>('/admin/system-mail-templates'),
  });
  const systemTemplates = systemQ.data ?? [];
  const presetsQ = useQuery({
    queryKey: ['admin', 'ops', 'mail-presets'],
    queryFn: () => apiJson<MailPreset[]>('/admin/mail-template-presets'),
    staleTime: Infinity,
  });
  const [varSearch, setVarSearch] = useState('');

  // VIEWER has no "new" form: it opens the first template read-only.
  const [selectedId, setSelectedId] = useState<string | null>(canEditCustom ? NEW : null);
  const firstId = systemTemplates[0] ? SYS + systemTemplates[0].code : templates[0]?.id;
  const activeId = selectedId ?? firstId ?? null;
  const system = systemTemplates.find((t) => SYS + t.code === activeId);
  const selected = templates.find((t) => t.id === activeId);
  // System templates: ADMIN only, and only subject/body (no delete, active flag or alt-branch flag).
  const canEdit = system ? can.isAdmin : canEditCustom;
  const original: Draft = system
    ? { ...EMPTY, name: system.name, subject: system.subject, bodyHtml: system.bodyHtml }
    : selected
      ? { ...EMPTY, ...selected, bodyHtml: selected.bodyHtml ?? '' }
      : EMPTY;
  const [draft, setDraft] = useState<Draft>(EMPTY);
  // Reload the form when the selection (or its server copy) changes.
  const originalKey = JSON.stringify([activeId, original]);
  useEffect(() => setDraft((JSON.parse(originalKey) as [string, Draft])[1]), [originalKey]);

  const altLocked = !system && usesAltBranch(draft);
  const effective = { ...draft, requiresAltBranch: draft.requiresAltBranch || altLocked };
  const dirty = canEdit && JSON.stringify(effective) !== JSON.stringify(original);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const select = (id: string) => {
    if (id === activeId || !confirmDiscard(dirty)) return;
    setSelectedId(id);
    onResult(null, null);
  };

  // Variable chips insert at the caret of the field last focused (body by default).
  const subjectRef = useRef<TokenInputHandle>(null);
  const bodyRef = useRef<RichHtmlEditorHandle>(null);
  const lastField = useRef<'subject' | 'bodyHtml'>('bodyHtml');
  const insertVar = (key: string) => {
    // Goes to the field focused last (chips keep focus via mousedown preventDefault).
    // Computed paragraphs render empty in subjects, so they always go to the body.
    if (lastField.current === 'subject' && !COMPUTED_VARS.has(key)) subjectRef.current?.insertVariable(key);
    else bodyRef.current?.insertVariable(key);
  };

  // Debounced server render (same escaping/brand layout as a real send).
  const systemCode = system?.code;
  const [previewInput, setPreviewInput] = useState<{ subject: string; bodyHtml: string; systemCode?: string }>({ subject: '', bodyHtml: '' });
  useEffect(() => {
    const t = setTimeout(() => setPreviewInput({ subject: draft.subject, bodyHtml: draft.bodyHtml, ...(systemCode ? { systemCode } : {}) }), 400);
    return () => clearTimeout(t);
  }, [draft.subject, draft.bodyHtml, systemCode]);
  const previewQ = useQuery({
    queryKey: ['admin', 'ops', 'template-preview', previewInput],
    enabled: !!(previewInput.subject || previewInput.bodyHtml),
    placeholderData: keepPreviousData,
    queryFn: () =>
      apiJson<{ subject: string; html: string }>('/admin/mail-templates/preview', {
        method: 'POST',
        body: JSON.stringify(previewInput),
      }),
  });

  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<MailTemplate | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'ops', 'templates'] });

  async function save() {
    setBusy(true);
    onResult(null, null);
    // Jodit syncs on a debounce: take the body straight from the editor so the last keystrokes are saved.
    const bodyHtml = bodyRef.current?.getValue() ?? draft.bodyHtml;
    const payload = { ...draft, bodyHtml, requiresAltBranch: draft.requiresAltBranch || (!system && usesAltBranch({ ...draft, bodyHtml })) };
    try {
      if (system) {
        const { subject } = draft;
        await apiJson(`/admin/system-mail-templates/${system.code}`, { method: 'PUT', body: JSON.stringify({ subject, bodyHtml }) });
        await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'system-templates'] });
        onResult('자동 발송 메일을 저장했습니다.', null);
      } else if (selected) {
        await apiJson(`/admin/mail-templates/${selected.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        await refresh();
        onResult('메일 템플릿을 저장했습니다.', null);
      } else {
        const { name, subject, requiresAltBranch } = payload;
        const created = await apiJson<MailTemplate>('/admin/mail-templates', {
          method: 'POST',
          body: JSON.stringify({ name, subject, bodyHtml, requiresAltBranch }),
        });
        await refresh();
        setSelectedId(created.id);
        onResult('메일 템플릿을 등록했습니다.', null);
      }
    } catch (e) {
      onResult(null, formatApiError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(t: MailTemplate) {
    setBusy(true);
    setDeleteError(null);
    try {
      await apiJson(`/admin/mail-templates/${t.id}`, { method: 'DELETE' });
      await refresh();
      setConfirmDelete(null);
      setSelectedId(canEditCustom ? NEW : null);
      onResult('템플릿을 삭제했습니다.', null);
    } catch (e) {
      setDeleteError(formatApiError(e));
    } finally {
      setBusy(false);
    }
  }

  const readOnly = !canEdit;
  const inputCls = 'w-full rounded-lg border border-stone-200 px-2.5 py-2 disabled:bg-stone-50 disabled:text-stone-600';

  return (
    <div className="space-y-3 text-xs">
      <p className="rounded-xl border border-[#E7E2DA] bg-white px-4 py-2.5 text-stone-600">
        <span className="font-semibold text-stone-800">자동 발송 메일</span> 은 예약 확정·변경·취소·리마인더·보증금 등 시스템이
        자동으로 보내는 메일입니다. 삭제할 수 없고 제목·본문만 수정할 수 있습니다(관리자). <span className="font-semibold text-stone-800">수동 메일 템플릿</span> 은
        직원이 예약 상세에서 골라 직접 보내는 메일입니다.
      </p>
      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* Template list */}
      <div className="space-y-2" data-testid="mail-template-list">
        <p className="px-1 pt-1 font-bold text-stone-700">자동 발송 메일</p>
        {systemTemplates.map((t) => (
          <button
            key={t.code}
            type="button"
            onClick={() => select(SYS + t.code)}
            data-testid={`mail-system-item-${t.code}`}
            aria-current={SYS + t.code === activeId || undefined}
            className={`block w-full rounded-xl border bg-white px-3 py-2.5 text-left ${
              SYS + t.code === activeId ? 'border-[#8B2635] ring-1 ring-[#8B2635]' : 'border-[#E7E2DA] hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-stone-900">{t.name}</span>
              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700">자동</span>
            </div>
            <div className="mt-0.5 truncate text-stone-500">{t.subject}</div>
          </button>
        ))}
        {systemQ.isError && <p className="px-1 text-rose-700">{formatApiError(systemQ.error)}</p>}
        <p className="px-1 pt-2 font-bold text-stone-700">수동 메일 템플릿</p>
        {canEditCustom && (
          <button
            type="button"
            onClick={() => select(NEW)}
            data-testid="mail-template-new"
            className={`flex w-full items-center gap-1.5 rounded-xl border px-3 py-2.5 font-semibold ${
              activeId === NEW ? 'border-[#8B2635] bg-[#8B2635]/5 text-[#8B2635]' : 'border-dashed border-stone-300 text-stone-600 hover:bg-stone-50'
            }`}
          >
            <Plus className="h-4 w-4" /> 새 템플릿
          </button>
        )}
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => select(t.id)}
            data-testid={`mail-template-item-${t.id}`}
            aria-current={t.id === activeId || undefined}
            className={`block w-full rounded-xl border bg-white px-3 py-2.5 text-left ${
              t.id === activeId ? 'border-[#8B2635] ring-1 ring-[#8B2635]' : 'border-[#E7E2DA] hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className={`font-bold ${t.isActive ? 'text-stone-900' : 'text-stone-400 line-through'}`}>{t.name}</span>
              {!t.isActive && <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">비활성</span>}
              {t.requiresAltBranch && (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">대체 지점</span>
              )}
            </div>
            <div className="mt-0.5 truncate text-stone-500">{t.subject}</div>
          </button>
        ))}
        {templatesQ.isSuccess && templates.length === 0 && (
          <p className="rounded-xl border border-dashed border-stone-300 px-3 py-4 text-center text-stone-500">
            등록된 수동 메일 템플릿이 없습니다.
          </p>
        )}
      </div>

      {/* Editor + preview */}
      {activeId && (
        <div className="grid gap-4 min-[1600px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            data-testid="mail-template-editor"
            className="@container space-y-3 rounded-2xl border border-[#E7E2DA] bg-white p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-stone-900">
                {system ? '자동 발송 메일' : selected ? (readOnly ? '템플릿 보기' : '템플릿 수정') : '새 수동 메일 템플릿 추가'}
              </p>
              {readOnly && <span className="rounded bg-stone-100 px-2 py-0.5 text-stone-500">읽기 전용</span>}
            </div>
            {system ? (
              <div className="space-y-1 rounded-xl bg-stone-50 px-3 py-2.5" data-testid="mail-system-info">
                <p className="text-sm font-bold text-stone-900">{system.name}</p>
                <p className="text-stone-600">{system.description}</p>
              </div>
            ) : (
            <label className="block space-y-1">
              <span className="font-semibold text-stone-700">템플릿 이름</span>
              <input
                required
                disabled={readOnly}
                maxLength={100}
                placeholder="템플릿 이름 (예: 대체 지점 안내)"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                className={inputCls}
              />
            </label>
            )}
            <div className="space-y-1">
              <span className="font-semibold text-stone-700">메일 제목</span>
              <TokenInput
                ref={subjectRef}
                readOnly={readOnly}
                maxLength={200}
                ariaLabel="메일 제목"
                testId="mail-subject"
                placeholder="메일 제목 (변수는 오른쪽 목록에서 넣습니다)"
                value={draft.subject}
                onFocus={() => (lastField.current = 'subject')}
                onChange={(subject) => setDraft((d) => ({ ...d, subject }))}
              />
            </div>
            <div className="space-y-1">
              <span className="font-semibold text-stone-700">본문</span>
              {/* Editor | variable panel side by side when the form is wide enough, panel below otherwise. */}
              <div className="grid items-start gap-2 @2xl:grid-cols-[minmax(0,1fr)_220px]">
                <Suspense fallback={<p className="rounded-lg border border-stone-200 px-3 py-10 text-center text-stone-500">편집기를 불러오는 중...</p>}>
                  <RichHtmlEditor
                    ref={bodyRef}
                    readOnly={readOnly}
                    presets={presetsQ.data ?? []}
                    placeholder="본문을 입력하세요. 변수는 오른쪽 목록, 표·버튼은 툴바의 블록 메뉴로 넣습니다."
                    value={draft.bodyHtml}
                    onFocus={() => (lastField.current = 'bodyHtml')}
                    onChange={(bodyHtml) => setDraft((d) => ({ ...d, bodyHtml }))}
                  />
                </Suspense>
                {!readOnly && (
                  <div
                    data-testid="mail-template-vars"
                    className="flex max-h-[560px] flex-col rounded-xl border border-stone-200 bg-stone-50 @2xl:sticky @2xl:top-4"
                  >
                    <div className="border-b border-stone-200 p-2">
                      <p className="mb-1.5 font-semibold text-stone-700">변수</p>
                      <label className="flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2 py-1">
                        <Search className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                        <input
                          value={varSearch}
                          onChange={(e) => setVarSearch(e.target.value)}
                          placeholder="변수 검색"
                          aria-label="변수 검색"
                          data-testid="mail-var-search"
                          className="w-full min-w-0 bg-transparent outline-none"
                        />
                      </label>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                      {variableGroups(system?.variables).map((g) => {
                        const q = varSearch.trim().toLowerCase();
                        const vars = q ? g.vars.filter(([key, label]) => key.includes(q) || label.includes(q)) : g.vars;
                        if (!vars.length) return null;
                        return (
                          <details key={g.group} open className="group mb-1">
                            <summary className="cursor-pointer select-none rounded px-1.5 py-1 font-semibold text-stone-600 hover:bg-stone-100">
                              {g.group} <span className="font-normal text-stone-400">{vars.length}</span>
                            </summary>
                            {vars.map(([key, label]) => (
                              <button
                                key={key}
                                type="button"
                                title={COMPUTED_VARS.has(key) ? `${label} (본문 전용)` : label}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => insertVar(key)}
                                data-testid={`mail-var-${key}`}
                                className="block w-full truncate rounded px-2 py-1 text-left font-mono text-stone-700 hover:bg-white hover:text-[#8B2635]"
                              >
                                {/* Mail bodies are English: list the variable key, Korean only on hover. */}
                                {key}
                              </button>
                            ))}
                          </details>
                        );
                      })}
                      <p className="px-1.5 pt-1 text-[11px] text-stone-400">클릭하면 마지막으로 선택한 칸(제목/본문)의 커서 위치에 들어갑니다.</p>
                    </div>
                  </div>
                )}
              </div>
              <span className="block text-stone-500">
                브랜드 헤더·로고·푸터는 발송 시 자동으로 감쌉니다. 본문만 작성하세요. &lt;script&gt; 등은 저장 시 제거됩니다.
              </span>
            </div>
            {!system && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={readOnly || altLocked}
                checked={effective.requiresAltBranch}
                onChange={(e) => setDraft((d) => ({ ...d, requiresAltBranch: e.target.checked }))}
                className="accent-[#8B2635]"
              />
              <span>
                대체 지점 선택 필수
                {altLocked && <span className="text-stone-500"> — 대체 지점 변수를 사용해 자동 설정됨</span>}
              </span>
            </label>
            )}
            {selected && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={draft.isActive}
                  onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))}
                  className="accent-[#8B2635]"
                  data-testid="mail-template-active"
                />
                <span>활성 (끄면 예약 상세의 수동 발송 목록에서 숨겨집니다)</span>
              </label>
            )}
            {canEdit && (
              <div className="flex items-center justify-between gap-2 pt-1">
                {selected ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmDelete(selected);
                    }}
                    className="rounded-lg border border-rose-200 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    삭제
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  {dirty && (
                    <button
                      type="button"
                      onClick={() => setDraft(original)}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
                    >
                      되돌리기
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busy || ((!!selected || !!system) && !dirty) || !draft.bodyHtml.trim() || !draft.subject.trim()}
                    className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
                  >
                    {selected || system ? '저장' : '등록'}
                  </button>
                </div>
              </div>
            )}
          </form>

          <div className="space-y-2 rounded-2xl border border-[#E7E2DA] bg-white p-4" data-testid="mail-template-preview">
            <p className="font-bold text-stone-900">미리보기</p>
            <p className="text-stone-500">
              샘플 고객(Jane Doe, 4명, 7일 뒤 18:30)과 실제 지점 정보(첫 번째 지점, 대체 지점은 두 번째 지점)로 렌더링합니다.
            </p>
            {previewQ.data ? (
              <>
                <p className="rounded-lg bg-stone-50 px-2.5 py-2">
                  <span className="text-stone-500">제목: </span>
                  <span className="font-semibold text-stone-900" data-testid="mail-preview-subject">
                    {previewQ.data.subject}
                  </span>
                </p>
                {/* Empty sandbox: template HTML renders without scripts, forms or same-origin access. */}
                <iframe
                  title="메일 미리보기"
                  sandbox=""
                  srcDoc={previewQ.data.html}
                  data-testid="mail-preview-frame"
                  className="h-[560px] w-full rounded-lg border border-stone-200 bg-white"
                />
              </>
            ) : (
              <p className="rounded-lg border border-dashed border-stone-300 px-3 py-10 text-center text-stone-500">
                {previewQ.isError ? formatApiError(previewQ.error) : '제목이나 본문을 입력하면 미리보기가 표시됩니다.'}
              </p>
            )}
          </div>
        </div>
      )}

      {confirmDelete && (
        <ModalFrame title="템플릿 삭제" onClose={() => setConfirmDelete(null)} busy={busy} testId="mail-template-delete-dialog">
          <p className="text-stone-800">
            <span className="font-semibold">{confirmDelete.name}</span> 템플릿을 삭제합니다. 되돌릴 수 없습니다.
          </p>
          <p className="text-stone-600">잠시 쓰지 않을 템플릿이라면 삭제 대신 '활성'을 꺼 두세요.</p>
          {deleteError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
              {deleteError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(null)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove(confirmDelete)}
              data-testid="mail-template-delete-confirm"
              className="rounded-lg bg-red-700 px-3 py-1.5 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {busy ? '삭제 중...' : '삭제 확인'}
            </button>
          </div>
        </ModalFrame>
      )}
      </div>
    </div>
  );
}
