import { Select } from '../../components/ui/Select';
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
import { Spinner } from '../../components/ui/Spinner';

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
  /** false = this automatic mail is not sent. Absent on older API responses = on. */
  isActive?: boolean;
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
      ['promo', '프로모션 (예약 시 적용된 지점 프로모션, 영문 · 없으면 빈 값)'],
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
    group: '예약금',
    vars: [
      ['deposit_amount', '예약금'],
      ['deposit_status', '예약금 상태'],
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
  { group: '서명', vars: [['signature', '서명']] },
  {
    group: '계산 문단',
    vars: [
      ['deposit_notice', '예약금 안내 문단'],
      ['cancel_reason', '자동 취소 사유 문장 (시스템 자동 취소일 때만, 그 밖에는 빈 값)'],
      ['change_summary', '변경 내역 표'],
    ],
  },
];
// Paragraphs the server computes per mail: only offered where the system template lists them, and never in subjects.
const COMPUTED_VARS = new Set(['deposit_notice', 'cancel_reason', 'change_summary']);
// Render empty in subjects (the server expands them in bodies only): picked from the subject, they go to the body.
const BODY_ONLY_VARS = new Set([...COMPUTED_VARS, 'signature']);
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
const SHOW_INACTIVE_KEY = 'wbj.mailTemplates.showInactive';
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
  // Writing templates is ADMIN-only since api 1.10.0; MANAGER reads them (and sends from a reservation).
  const canEditCustom = can.isAdmin;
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

  // Nothing picked yet = the first template in the list.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The dropdown hides switched-off templates unless "비활성 포함" is ticked (ticked for you when you save one as inactive).
  // Remembered across reloads, so a template you just switched off is still listed after a refresh.
  const [showInactive, setShowInactiveState] = useState(() => localStorage.getItem(SHOW_INACTIVE_KEY) === '1');
  const setShowInactive = (on: boolean) => {
    localStorage.setItem(SHOW_INACTIVE_KEY, on ? '1' : '0');
    setShowInactiveState(on);
  };
  const allOptions = [
    ...systemTemplates.map((t) => ({ value: SYS + t.code, label: t.name, isActive: t.isActive ?? true })),
    ...templates.map((t) => ({ value: t.id, label: t.name, isActive: t.isActive })),
  ];
  const options = allOptions.filter((o) => showInactive || o.isActive);
  const firstId = options[0]?.value;
  const activeId = selectedId ?? firstId ?? null;
  const system = systemTemplates.find((t) => SYS + t.code === activeId);
  const selected = templates.find((t) => t.id === activeId);
  // System templates: ADMIN only, and only subject/body (no delete, active flag or alt-branch flag).
  const canEdit = system ? can.isAdmin : canEditCustom;
  const original: Draft = system
    ? { ...EMPTY, name: system.name, subject: system.subject, bodyHtml: system.bodyHtml, isActive: system.isActive ?? true }
    : selected
      ? { ...EMPTY, ...selected, bodyHtml: selected.bodyHtml ?? '' }
      : EMPTY;
  const [draft, setDraft] = useState<Draft>(EMPTY);
  // Reload the form when the selection (or its server copy) changes.
  const originalKey = JSON.stringify([activeId, original]);
  useEffect(() => setDraft((JSON.parse(originalKey) as [string, Draft])[1]), [originalKey]);

  const altLocked = !system && usesAltBranch(draft);
  // "Alt branch required" is derived, not asked: true exactly when an alt-branch variable is used.
  const effective = { ...draft, requiresAltBranch: altLocked };
  const dirty =
    canEdit &&
    JSON.stringify(effective) !== JSON.stringify({ ...original, requiresAltBranch: !system && usesAltBranch(original) });
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const select = async (id: string) => {
    if (id === activeId || !(await confirmDiscard(dirty))) return;
    setSelectedId(id);
    onResult(null, null);
  };

  // The variable picker inserts at the caret of the subject or body.
  const subjectRef = useRef<TokenInputHandle>(null);
  const bodyRef = useRef<RichHtmlEditorHandle>(null);
  // Which field holds the caret right now; null (button disabled) when it is anywhere else, e.g. the template name.
  const [activeField, setActiveField] = useState<'subject' | 'bodyHtml' | null>(null);
  const [varsOpen, setVarsOpen] = useState(false);
  const varsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onIn = (e: FocusEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || varsRef.current?.contains(el)) return; // the picker's own search box keeps the field
      setActiveField(el.closest('[data-testid="mail-subject"]') ? 'subject' : el.closest('.jodit-wysiwyg, .jodit-source') ? 'bodyHtml' : null);
    };
    const onOut = (e: FocusEvent) => {
      if (!e.relatedTarget) setActiveField(null);
    };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
  const insertVar = (key: string) => {
    if (activeField === 'subject' && !BODY_ONLY_VARS.has(key)) subjectRef.current?.insertVariable(key);
    else bodyRef.current?.insertVariable(key);
    setVarsOpen(false);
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
    const payload = { ...draft, bodyHtml, requiresAltBranch: !system && usesAltBranch({ ...draft, bodyHtml }) };
    try {
      // Pin what is being saved, and keep it listed if it was just switched off.
      if (activeId && activeId !== NEW) setSelectedId(activeId);
      if (!draft.isActive) setShowInactive(true);
      if (system) {
        const { subject, isActive } = draft;
        await apiJson(`/admin/system-mail-templates/${system.code}`, {
          method: 'PUT',
          body: JSON.stringify({ subject, bodyHtml, isActive }),
        });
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
          body: JSON.stringify({ name, subject, bodyHtml, requiresAltBranch, isActive: draft.isActive }),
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
      setSelectedId(null);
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
      <p className="rounded-xl border border-(--separator) bg-white px-4 py-2.5 text-stone-600">
        <span className="font-semibold text-stone-800">자동 발송 메일</span> 은 예약 확정·변경·취소·리마인더·예약금 등 시스템이
        자동으로 보내는 메일입니다. 삭제할 수 없고 제목·본문만 수정할 수 있습니다(관리자). <span className="font-semibold text-stone-800">수동 메일 템플릿</span> 은
        직원이 예약 상세에서 골라 직접 보내는 메일입니다.
      </p>
      <div className="space-y-3">
      {/* Template picker: one dropdown, like the slots and branches tabs. */}
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={activeId ?? ''}
          onChange={select}
          placeholder={activeId === NEW ? '새 수동 템플릿' : '템플릿 선택'}
          aria-label="템플릿 선택"
          data-testid="mail-template-select"
          options={options.map(({ value, label }) => ({ value, label }))}
          renderOption={(o) => {
            const auto = o.value.startsWith(SYS);
            const inactive = !allOptions.find((x) => x.value === o.value)?.isActive;
            return (
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    auto ? 'bg-sky-50 text-sky-700' : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {auto ? '자동' : '수동'}
                </span>
                <span className={`truncate ${inactive ? 'text-stone-400' : ''}`}>{o.label}</span>
                {inactive && <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">비활성</span>}
              </span>
            );
          }}
          className="w-72 max-w-full rounded-lg border-stone-200 bg-white px-2 py-1.5"
        />
        <label className="flex items-center gap-1.5 text-stone-600">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={async (e) => {
              const on = e.target.checked;
              // Hiding inactive ones while one of them is open: move to the first active template.
              const current = allOptions.find((o) => o.value === activeId);
              if (!on && current && !current.isActive) {
                if (!(await confirmDiscard(dirty))) return;
                setSelectedId(allOptions.find((o) => o.isActive)?.value ?? null);
              }
              setShowInactive(on);
            }}
            className="accent-(--select-fg)"
            data-testid="mail-template-show-inactive"
          />
          비활성 포함
        </label>
        {canEditCustom && (
          <button
            type="button"
            onClick={() => select(NEW)}
            data-testid="mail-template-new"
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold ${
              activeId === NEW ? 'border-(--select-fg)/30 bg-(--select-bg) text-(--select-fg)' : 'border-stone-300 text-stone-700 hover:bg-stone-50'
            }`}
          >
            <Plus className="h-3.5 w-3.5" /> 새 수동 템플릿
          </button>
        )}
      </div>
      {systemQ.isError && <p className="px-1 text-rose-700">{formatApiError(systemQ.error)}</p>}

      {/* Editor + preview */}
      {activeId && (
        <div className="grid gap-3 min-[1400px]:grid-cols-[minmax(0,3fr)_minmax(380px,2fr)]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            data-testid="mail-template-editor"
            className="@container space-y-3 rounded-2xl border border-(--separator) bg-white p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-stone-900">
                {system ? '자동 발송 메일' : selected ? (readOnly ? '템플릿 보기' : '템플릿 수정') : '새 수동 메일 템플릿 추가'}
              </p>
              {readOnly && <span className="rounded bg-stone-100 px-2 py-0.5 text-stone-500">읽기 전용</span>}
              {!readOnly && (
                <div
                  ref={varsRef}
                  className="relative"
                  onKeyDown={(e) => e.key === 'Escape' && setVarsOpen(false)}
                >
                  {/* mousedown is cancelled so the caret stays in the subject/body while picking. */}
                  <button
                    type="button"
                    disabled={!activeField}
                    title={activeField ? undefined : '메일 제목이나 본문에 커서를 둔 뒤 누르세요'}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setVarSearch('');
                      setVarsOpen((o) => !o);
                    }}
                    data-testid="mail-var-add"
                    className="flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" /> 변수 삽입
                  </button>
                  {varsOpen && activeField && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setVarsOpen(false);
                        }}
                      />
                      <div
                        data-testid="mail-template-vars"
                        className="absolute right-0 z-50 mt-1 flex max-h-80 w-64 flex-col rounded-xl border border-stone-200 bg-stone-50 shadow-lg"
                      >
                    <div className="border-b border-stone-200 p-2">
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
                                className="block w-full truncate rounded px-2 py-1 text-left font-mono text-stone-700 hover:bg-white hover:text-stone-900"
                              >
                                {/* Mail bodies are English: list the variable key, Korean only on hover. */}
                                {key}
                              </button>
                            ))}
                          </details>
                        );
                      })}
                    </div>
                      </div>
                    </>
                  )}
                </div>
              )}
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
                placeholder="메일 제목 (변수는 위의 변수 삽입 버튼으로 넣습니다)"
                value={draft.subject}
                onChange={(subject) => setDraft((d) => ({ ...d, subject }))}
              />
            </div>
            <div className="space-y-1">
              <span className="font-semibold text-stone-700">본문</span>
              <div>
                <Suspense fallback={<Spinner label="편집기를 불러오는 중..." className="rounded-lg border border-stone-200 py-10" />}>
                  <RichHtmlEditor
                    ref={bodyRef}
                    readOnly={readOnly}
                    presets={presetsQ.data ?? []}
                    placeholder="본문을 입력하세요. 변수는 위의 변수 삽입 버튼, 표·버튼은 툴바의 블록 메뉴로 넣습니다."
                    value={draft.bodyHtml}
                    onChange={(bodyHtml) => setDraft((d) => ({ ...d, bodyHtml }))}
                  />
                </Suspense>
              </div>
              <span className="block text-stone-500">
                브랜드 헤더·로고·푸터는 발송 시 자동으로 감쌉니다. 본문만 작성하세요.
              </span>
            </div>
            {(
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={draft.isActive}
                  onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))}
                  role="switch"
                  className="switch"
                  data-testid="mail-template-active"
                />
                <span>
                  {system
                    ? '활성 (끄면 이 메일은 자동으로 발송되지 않습니다)'
                    : '활성 (끄면 예약 상세의 수동 발송 목록에서 숨겨집니다)'}
                </span>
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

          <div className="space-y-2 rounded-2xl border border-(--separator) bg-white p-4" data-testid="mail-template-preview">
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
