import { formatApiError } from '../../api/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Settings } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AdminMe } from '../../api/queries';
import { Select } from '../../components/ui/Select';
import { confirmDiscard, useUnsavedChangesGuard } from '../../components/ui/useUnsavedChangesGuard';
import { useCan } from '../auth/useCan';
import { queryKeys } from '../../api/queries';
import { apiJson } from './api';
import { BookingPolicyForm } from './BookingPolicyForm';
import { BOOKING_MODE_OPTIONS, bookingModeLabel, CreateBranchDialog, I18nFields } from './BranchForms';
import { BranchListPanel } from './BranchListPanel';
import { fieldsChangedFromDefaults, i18nFromForm, NAME_LANGS, type AdminBranch } from './branches';
import { MailTemplatesTab } from './MailTemplatesTab';
import { MigrationTab } from './MigrationTab';
import { OperatingHoursEditor } from './OperatingHoursEditor';
import { normalizeHours, validateHours, type OperatingHour } from './operatingHours';
import { PaymentProvidersTab } from './PaymentProvidersTab';
import { SiteSettingsSwitch } from './SiteSettingsSwitch';
import { SlotsTab } from './SlotsTab';
import { UsersTab } from './UsersTab';

type Tab = 'slots' | 'branches' | 'mail' | 'holidays' | 'telegram' | 'payments' | 'users' | 'migration';
const TABS: Array<{ id: Tab; label: string; adminOnly?: boolean; superAdminOnly?: boolean }> = [
  { id: 'slots', label: '슬롯 관리' },
  { id: 'branches', label: '지점 · 영업시간 관리' },
  { id: 'mail', label: '메일 템플릿 관리' },
  { id: 'holidays', label: '공휴일 관리' },
  { id: 'telegram', label: '텔레그램 채널 관리', adminOnly: true },
  { id: 'payments', label: '결제 연동 관리', adminOnly: true },
  { id: 'users', label: '사용자 관리', adminOnly: true },
  { id: 'migration', label: '마이그레이션', superAdminOnly: true },
];

export function SettingsPage({ me }: { me: AdminMe }) {
  const isAdmin = me.role === 'ADMIN';
  const can = useCan(me);
  // VIEWER sees every non-admin tab read-only; edits need MANAGER+ on that branch (console-spec 2.2).
  const canEditBranch = (branchId: string) => can.isManagerOrAbove && can.canAccessBranch(branchId);
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const visibleTabs = TABS.filter((t) => (!t.adminOnly || isAdmin) && (!t.superAdminOnly || me.isSuperAdmin));
  const tab: Tab = visibleTabs.find((t) => t.id === params.get('tab'))?.id ?? 'slots';
  // Unsaved edits per form (branch-<id>, mail, slots); one route-level guard covers them all.
  const [dirtyForms, setDirtyForms] = useState<Record<string, boolean>>({});
  const markDirty = useCallback(
    (key: string, dirty: boolean) => setDirtyForms((m) => (!!m[key] === dirty ? m : { ...m, [key]: dirty })),
    [],
  );
  const markSlotsDirty = useCallback((dirty: boolean) => markDirty('slots', dirty), [markDirty]);
  const anyDirty = Object.values(dirtyForms).some(Boolean);
  useUnsavedChangesGuard(anyDirty);
  // Sticky unsaved banner sits under the mobile top bar (sticky there, a fixed sidebar at md+).
  const [bannerTop, setBannerTop] = useState(8);
  useEffect(() => {
    const gnb = document.querySelector<HTMLElement>('[data-testid="gnb"]');
    if (!gnb) return;
    const update = () => setBannerTop(getComputedStyle(gnb).position === 'sticky' ? gnb.offsetHeight : 8);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(gnb);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);
  // Fields focused while tabbing upward scroll clear of the sticky top bar + banner (~40px tall).
  useEffect(() => {
    if (!anyDirty) return;
    const html = document.documentElement;
    html.style.scrollPaddingTop = `${bannerTop + 48}px`;
    return () => {
      html.style.scrollPaddingTop = '';
    };
  }, [anyDirty, bannerTop]);
  const setTab = async (next: Tab) => {
    if (!(await confirmDiscard(anyDirty))) return false;
    setDirtyForms({});
    setHoursDraft(null);
    setParams({ tab: next });
    return true;
  };
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2000);
    return () => clearTimeout(t);
  }, [msg]);

  // Branch edit state
  const branchesQ = useQuery({
    queryKey: ['admin', 'ops', 'branches'],
    enabled: tab === 'branches' || tab === 'users' || tab === 'slots',
    queryFn: () => apiJson<AdminBranch[]>('/admin/branches'),
  });
  // Branch names and modes also feed the public branch list used by the other screens.
  const refreshBranches = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'ops', 'branches'] }),
      qc.invalidateQueries({ queryKey: queryKeys.branches }),
    ]);
  const [creatingBranch, setCreatingBranch] = useState(false);
  // Operating-hours edits of the open branch (null = server values); the branch form's one [저장] sends them.
  const [hoursDraft, setHoursDraft] = useState<{ branchId: string; rows: OperatingHour[] } | null>(null);
  // Branch save in flight: the form is locked so edits made meanwhile are not dropped or marked clean.
  const [saving, setSaving] = useState(false);
  const branchFieldsRef = useRef<HTMLFieldSetElement>(null);

  // Branches tab: the list, or one branch's detail when ?branch=<id> (browser back returns to the list).
  const pickedBranchId = params.get('branch');
  const shownBranch = pickedBranchId ? branchesQ.data?.find((b) => b.id === pickedBranchId) : undefined;
  const openBranch = async (branchId: string | null) => {
    if (!(await confirmDiscard(anyDirty))) return;
    setDirtyForms({});
    setHoursDraft(null);
    setParams(branchId ? { tab: 'branches', branch: branchId } : { tab: 'branches' });
  };
  // Browser Back/Forward can switch tab or branch without the in-page confirm path: drop the old forms' dirty keys.
  useEffect(() => {
    setDirtyForms({});
    setHoursDraft(null);
  }, [tab, pickedBranchId]);
  // The open branch vanished from a refetched list: drop its form's dirty keys and hours draft.
  const branchGone = !!pickedBranchId && !!branchesQ.data && !shownBranch;
  useEffect(() => {
    if (!branchGone || !pickedBranchId) return;
    markDirty(`branch-${pickedBranchId}`, false);
    markDirty(`hours-${pickedBranchId}`, false);
    setHoursDraft(null);
  }, [branchGone, pickedBranchId, markDirty]);
  const markOrderDirty = useCallback((dirty: boolean) => markDirty('branch-order', dirty), [markDirty]);
  const markPolicyDirty = useCallback((dirty: boolean) => markDirty('booking-policy', dirty), [markDirty]);

  // Holidays state
  const [holidayYear, setHolidayYear] = useState(() => new Date().getFullYear());
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  // MANUAL holiday whose name is being edited (the API refuses renaming API-synced rows).
  const [renaming, setRenaming] = useState<{ date: string; name: string } | null>(null);
  const holidaysQ = useQuery({
    queryKey: ['admin', 'ops', 'holidays', holidayYear],
    enabled: tab === 'holidays',
    queryFn: () =>
      apiJson<Array<{ holidayDate: string; name: string; source: string; isActive: boolean; adminOverride: boolean }>>(
        `/admin/holidays?year=${holidayYear}`,
      ),
  });

  const markMailDirty = useCallback((dirty: boolean) => markDirty('mail', dirty), [markDirty]);

  // Telegram channels state
  const tgQ = useQuery({
    queryKey: ['admin', 'ops', 'telegram-channels'],
    enabled: tab === 'telegram' && isAdmin,
    queryFn: () =>
      apiJson<Array<{ code: 'HQ' | 'ALERT'; chatId: string | null; updatedAt: string }>>(
        '/admin/telegram-channels',
      ),
  });

  async function runAction(fn: () => Promise<string | void>, successMsg: string) {
    setErr(null);
    setMsg(null);
    try {
      setMsg((await fn()) || successMsg);
    } catch (e) {
      setErr(formatApiError(e));
    }
  }

  return (
    <section className="space-y-4" data-testid="settings-page" data-dirty={anyDirty || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E2DA] bg-white p-4">
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-[#8B2635]" />
          <h1 className="text-base font-bold text-stone-900">운영 설정</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                data-testid={`settings-tab-${t.id}`}
                onClick={async () => {
                  if (t.id === tab || !(await setTab(t.id))) return;
                  setErr(null);
                  setMsg(null);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  tab === t.id
                    ? 'bg-[#8B2635] text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
      </div>

      {/* Results show as a toast so they are seen wherever the page is scrolled. Errors stay until closed. */}
      {(msg || err) && (
        <div
          role={err ? 'alert' : 'status'}
          data-testid="settings-toast"
          className={`fixed bottom-20 left-1/2 z-[60] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg sm:bottom-6 ${
            err ? 'bg-rose-700 text-white' : 'toast-fade border border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {err ?? msg}
          {err && (
            <button type="button" onClick={() => setErr(null)} aria-label="닫기" className="font-bold opacity-80 hover:opacity-100">
              ×
            </button>
          )}
        </div>
      )}

      {/* The live region stays mounted so screen readers announce the text when it appears; mb-0 keeps the
          empty wrapper from adding a space-y gap (the banner carries it). */}
      <div role="status" className="sticky z-20 mb-0" style={{ top: bannerTop }}>
        {anyDirty && (
          <p
            data-testid="unsaved-banner"
            className="mb-4 rounded-lg border border-amber-200 text-center bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 shadow-sm"
          >
            저장하지 않은 변경 사항이 있습니다.
          </p>
        )}
      </div>

      {tab === 'slots' && (
        <SlotsTab
          me={me}
          branches={branchesQ.data ?? []}
          onDirtyChange={markSlotsDirty}
          onResult={(m, e) => {
            setMsg(m);
            setErr(e);
          }}
        />
      )}

      {/* Branches tab */}
      {tab === 'branches' && (
        <div className="space-y-3">
          {shownBranch ? (
            <button
              type="button"
              onClick={() => void openBranch(null)}
              data-testid="branch-back-to-list"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100"
            >
              <ChevronLeft className="h-4 w-4" />
              지점 목록
            </button>
          ) : (
            branchesQ.data && (
              <>
                {isAdmin && (
                  <SiteSettingsSwitch
                    onResult={(m, e) => {
                      setMsg(m);
                      setErr(e);
                    }}
                  />
                )}
                {isAdmin && (
                  <BookingPolicyForm
                    onDirtyChange={markPolicyDirty}
                    onResult={(m, e) => {
                      setMsg(m);
                      setErr(e);
                    }}
                  />
                )}
                {isAdmin && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={async () => (await confirmDiscard(anyDirty)) && setCreatingBranch(true)}
                      data-testid="create-branch-btn"
                      className="rounded-xl bg-[#8B2635] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#731F2B]"
                    >
                      지점 추가
                    </button>
                  </div>
                )}
                <BranchListPanel
                  branches={branchesQ.data}
                  canReorder={isAdmin}
                  onOpen={openBranch}
                  onDirtyChange={markOrderDirty}
                  onSaved={refreshBranches}
                  onResult={(m, e) => {
                    setMsg(m);
                    setErr(e);
                  }}
                />
              </>
            )
          )}
          {creatingBranch && (
            <CreateBranchDialog
              onClose={() => setCreatingBranch(false)}
              onCreated={(created) => {
                setCreatingBranch(false);
                setDirtyForms({});
                setHoursDraft(null);
                setParams({ tab: 'branches', branch: created.id });
                setErr(null);
                setMsg(`${created.nameI18n.ko} 지점을 등록했습니다. 노출 상태는 ${bookingModeLabel(created.bookingMode)}입니다.`);
                void refreshBranches();
              }}
            />
          )}
          {(shownBranch ? [shownBranch] : []).map((b) => {
            const serverHours = normalizeHours(b.operatingHours);
            const hoursRows = hoursDraft?.branchId === b.id ? hoursDraft.rows : serverHours;
            const hoursError = validateHours(hoursRows);
            const fieldsDirty = !!dirtyForms[`branch-${b.id}`];
            const hoursDirty = !!dirtyForms[`hours-${b.id}`];
            // Dirty = differs from the server values, so typing a value back clears it (and the banner).
            const checkFieldsDirty = (mode: string) =>
              markDirty(
                `branch-${b.id}`,
                mode !== b.bookingMode || (!!branchFieldsRef.current && fieldsChangedFromDefaults(branchFieldsRef.current)),
              );
            return (
            <form
              key={b.id}
              data-testid={`branch-form-${b.id}`}
              onSubmit={(e) => {
                e.preventDefault();
                if (saving) return;
                if (!canEditBranch(b.id)) return setErr('이 지점을 수정할 권한이 없습니다.');
                if (hoursError) return setErr(hoursError);
                if (!fieldsDirty && !hoursDirty) return;
                const fd = new FormData(e.currentTarget);
                setSaving(true);
                void runAction(async () => {
                  // PATCH first, then PUT hours; a failed part keeps its inputs and stays dirty.
                  if (fieldsDirty) {
                    await apiJson(`/admin/branches/${b.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        // ja/zh names have no inputs: send the stored ones back, as the API replaces the whole object.
                        nameI18n: { ja: b.nameI18n.ja || undefined, zh: b.nameI18n.zh || undefined, ...i18nFromForm(fd, 'nameI18n') },
                        // No promo text in any language = no banner.
                        promoTextI18n: Object.keys(i18nFromForm(fd, 'promoTextI18n')).length ? i18nFromForm(fd, 'promoTextI18n') : null,
                        address: String(fd.get('address') ?? '').trim(),
                        googleMapLink: String(fd.get('googleMapLink') || '').trim() || null,
                        isNew: fd.get('isNew') === 'on',
                        bookingMode: String(fd.get('bookingMode')),
                        maxPax: Number(fd.get('maxPax')),
                        googleMapEmbedUrl: String(fd.get('googleMapEmbedUrl') || '').trim() || null,
                        ...(isAdmin
                          ? { telegramChatId: String(fd.get('telegramChatId') || '').trim() || null }
                          : {}),
                      }),
                    });
                    markDirty(`branch-${b.id}`, false);
                  }
                  if (hoursDirty) {
                    try {
                      await apiJson(`/admin/branches/${b.id}/operating-hours`, {
                        method: 'PUT',
                        body: JSON.stringify({ hours: hoursRows }),
                      });
                    } catch (e) {
                      if (fieldsDirty) await refreshBranches();
                      throw new Error(
                        `${fieldsDirty ? '지점 정보는 저장했지만 ' : ''}영업시간은 저장하지 못했습니다: ${formatApiError(e)}`,
                      );
                    }
                    await refreshBranches();
                    setHoursDraft(null);
                    markDirty(`hours-${b.id}`, false);
                  } else await refreshBranches();
                }, `${b.nameI18n.ko} 설정을 저장했습니다.`).finally(() => setSaving(false));
              }}
              className="rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs"
            >
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <span className="text-sm font-bold text-stone-900">{b.nameI18n.ko}</span>
                  <span className="ml-2 font-mono text-stone-400" title="슬러그는 등록 후 바꿀 수 없습니다" data-testid={`branch-slug-${b.id}`}>
                    /{b.slug}
                  </span>
                </div>
                {canEditBranch(b.id) ? (
                  <button
                    type="submit"
                    disabled={(!fieldsDirty && !hoursDirty) || !!hoursError || saving}
                    data-testid={`branch-save-${b.id}`}
                    className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#731F2B] disabled:opacity-50"
                  >
                    {saving ? '저장 중...' : '저장'}
                  </button>
                ) : (
                  <span className="rounded bg-stone-100 px-2 py-1 text-[11px] text-stone-500">읽기 전용</span>
                )}
              </div>
              <fieldset
                ref={branchFieldsRef}
                disabled={!canEditBranch(b.id) || saving}
                onChange={(e) =>
                  checkFieldsDirty((e.currentTarget.elements.namedItem('bookingMode') as HTMLInputElement | null)?.value ?? b.bookingMode)
                }
                className="grid gap-3 disabled:opacity-80 sm:grid-cols-4"
              >
                <label className="space-y-1">
                  <span className="text-stone-500">노출 상태</span>
                  <Select
                    name="bookingMode"
                    defaultValue={b.bookingMode}
                    // No native change event reaches the fieldset's onChange, so check here (the hidden input still holds the old value).
                    onChange={checkFieldsDirty}
                    data-testid={`booking-mode-${b.id}`}
                    // Labels only; the API values stay ONLINE / WALK_IN_ONLY / HIDDEN.
                    options={BOOKING_MODE_OPTIONS}
                    className="w-full rounded-lg border-stone-200 bg-white px-2 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-500">최대 인원</span>
                  <input
                    type="number"
                    name="maxPax"
                    defaultValue={b.maxPax}
                    className="w-full rounded-lg border border-stone-200 px-2 py-1.5"
                  />
                </label>
                <I18nFields name="nameI18n" label="지점명" values={b.nameI18n} langs={NAME_LANGS} required maxLength={100} />
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-500">주소</span>
                  <input
                    type="text"
                    name="address"
                    maxLength={300}
                    defaultValue={b.address ?? ''}
                    className="w-full rounded-lg border border-stone-200 px-2 py-1.5"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-500">Google Maps 링크 (길찾기)</span>
                  <input
                    type="url"
                    name="googleMapLink"
                    pattern="https://.*"
                    defaultValue={b.googleMapLink ?? ''}
                    className="w-full rounded-lg border border-stone-200 px-2 py-1.5 font-mono"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-500">Google Maps Embed URL</span>
                  <input
                    type="text"
                    name="googleMapEmbedUrl"
                    defaultValue={b.googleMapEmbedUrl ?? ''}
                    placeholder="https://www.google.com/maps/embed?pb=... (지도 퍼가기 HTML을 붙여 넣어도 됩니다)"
                    // Google's "Embed a map" gives a whole <iframe> snippet: keep only its src.
                    onChange={(e) => {
                      const src = /<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i.exec(e.currentTarget.value)?.[1];
                      if (src) e.currentTarget.value = src.replaceAll('&amp;', '&');
                    }}
                    className="w-full rounded-lg border border-stone-200 px-2 py-1.5 font-mono"
                  />
                </label>
                {isAdmin && (
                  <label className="space-y-1">
                    <span className="text-stone-500">지점 텔레그램 Chat ID</span>
                    <input
                      type="text"
                      name="telegramChatId"
                      defaultValue={b.telegramChatId ?? ''}
                      className="w-full rounded-lg border border-stone-200 px-2 py-1.5 font-mono"
                    />
                  </label>
                )}
                <label className="flex items-center gap-2 pt-4">
                  <input type="checkbox" name="isNew" defaultChecked={b.isNew ?? false} className="h-4 w-4 accent-[#8B2635]" />
                  <span>신규 오픈 배지</span>
                </label>
                {/* 지점 소개 (descriptionI18n) has no input: unused, and the PATCH leaves the stored value alone. */}
                <I18nFields name="promoTextI18n" label="프로모션 문구 (모두 비우면 배너 없음)" values={b.promoTextI18n} />
              </fieldset>
              <OperatingHoursEditor
                branchId={b.id}
                rows={hoursRows}
                canEdit={canEditBranch(b.id) && !saving}
                onChange={(rows) => {
                  setHoursDraft({ branchId: b.id, rows });
                  markDirty(`hours-${b.id}`, JSON.stringify(rows) !== JSON.stringify(serverHours));
                }}
              />
            </form>
            );
          })}
        </div>
      )}

      {tab === 'mail' && (
        <MailTemplatesTab
          me={me}
          onDirtyChange={markMailDirty}
          onResult={(m, e) => {
            setMsg(m);
            setErr(e);
          }}
        />
      )}

      {/* Holidays tab */}
      {tab === 'holidays' && (
        <div className="space-y-4 rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={holidayYear}
                onChange={(e) => setHolidayYear(Number(e.target.value))}
                aria-label="연도"
                className="w-24 rounded-lg border border-stone-200 px-2.5 py-1.5 font-mono"
              />
              {isAdmin && (
              <button
                type="button"
                onClick={() =>
                  void runAction(async () => {
                    const res = await apiJson<{ syncedCount: number; deactivatedCount: number }>('/admin/holidays/sync', {
                      method: 'POST',
                      body: JSON.stringify({ year: holidayYear }),
                    });
                    await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'holidays'] });
                    return `${holidayYear}년 공휴일 동기화 완료 — 추가·갱신 ${res.syncedCount}건, 비활성화 ${res.deactivatedCount}건`;
                  }, `${holidayYear}년 공휴일을 동기화했습니다.`)
                }
                className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white"
              >
                공휴일 API 동기화
              </button>
              )}
            </div>
            {isAdmin && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                aria-label="수동 공휴일 날짜"
                className="rounded-lg border border-stone-200 px-2 py-1.5"
              />
              <input
                type="text"
                placeholder="수동 공휴일명"
                aria-label="수동 공휴일명"
                value={newHolidayName}
                onChange={(e) => setNewHolidayName(e.target.value)}
                className="rounded-lg border border-stone-200 px-2.5 py-1.5"
              />
              <button
                type="button"
                disabled={!newHolidayDate || !newHolidayName.trim()}
                onClick={() =>
                  void runAction(async () => {
                    await apiJson('/admin/holidays', {
                      method: 'POST',
                      body: JSON.stringify({
                        holidayDate: newHolidayDate,
                        name: newHolidayName.trim(),
                      }),
                    });
                    setNewHolidayDate('');
                    setNewHolidayName('');
                    await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'holidays'] });
                  }, '수동 공휴일을 추가했습니다.')
                }
                className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold"
              >
                추가
              </button>
            </div>
            )}
          </div>

          <div className="divide-y divide-stone-100">
            {(holidaysQ.data ?? []).map((h) => (
              <div key={h.holidayDate} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-mono font-bold text-stone-900">{h.holidayDate}</span>
                  {renaming?.date === h.holidayDate ? (
                    <form
                      className="ml-2 inline-flex items-center gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = renaming.name.trim();
                        if (!name || name === h.name) return setRenaming(null);
                        void runAction(async () => {
                          await apiJson(`/admin/holidays/${h.holidayDate}`, { method: 'PATCH', body: JSON.stringify({ name }) });
                          setRenaming(null);
                          await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'holidays'] });
                        }, '공휴일 이름을 수정했습니다.');
                      }}
                    >
                      <input
                        type="text"
                        autoFocus
                        required
                        maxLength={100}
                        value={renaming.name}
                        onChange={(e) => setRenaming({ date: h.holidayDate, name: e.target.value })}
                        onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                        aria-label={`${h.holidayDate} 공휴일 이름`}
                        data-testid={`holiday-name-input-${h.holidayDate}`}
                        className="rounded-lg border border-stone-200 px-2 py-1"
                      />
                      <button type="submit" className="rounded-lg bg-[#8B2635] px-2 py-1 font-semibold text-white">
                        저장
                      </button>
                      <button type="button" onClick={() => setRenaming(null)} className="rounded-lg border border-stone-300 px-2 py-1 font-semibold">
                        취소
                      </button>
                    </form>
                  ) : (
                    <span className="ml-2 text-stone-700">{h.name}</span>
                  )}
                  <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">
                    {h.source}
                  </span>
                  {h.adminOverride && (
                    <span
                      data-testid="holiday-admin-override"
                      title="관리자가 활성 여부를 직접 바꾼 API 공휴일 — 자동 동기화가 이 상태를 유지합니다"
                      className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                    >
                      관리자 지정
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() =>
                      void runAction(async () => {
                        await apiJson(`/admin/holidays/${h.holidayDate}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isActive: !h.isActive }),
                        });
                        await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'holidays'] });
                      }, '공휴일 활성 상태를 변경했습니다.')
                    }
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      h.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {h.isActive ? '활성' : '비활성'}
                  </button>
                  {isAdmin && h.source === 'MANUAL' && renaming?.date !== h.holidayDate && (
                    <button
                      type="button"
                      onClick={() => setRenaming({ date: h.holidayDate, name: h.name })}
                      data-testid={`holiday-rename-${h.holidayDate}`}
                      className="text-stone-600 hover:underline"
                    >
                      이름 수정
                    </button>
                  )}
                  {isAdmin && h.source === 'MANUAL' && (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(async () => {
                          await apiJson(`/admin/holidays/${h.holidayDate}`, { method: 'DELETE' });
                          await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'holidays'] });
                        }, '수동 공휴일을 삭제했습니다.')
                      }
                      className="text-rose-600 hover:underline"
                    >
                      삭제
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Telegram channels tab */}
      {tab === 'telegram' && isAdmin && (
        <div className="space-y-3 rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs">
          {(['HQ', 'ALERT'] as const).map((code) => {
            const label = code === 'HQ' ? '통합 예약알림' : '시스템알림';
            const current = (tgQ.data ?? []).find((c) => c.code === code);
            return (
              <form
                key={code}
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  const chatId = String(fd.get('chatId') || '').trim() || null;
                  void runAction(async () => {
                    await apiJson(`/admin/telegram-channels/${code}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ chatId }),
                    });
                    await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'telegram-channels'] });
                  }, `${label} 텔레그램 채널을 저장했습니다.`);
                }}
                className="flex flex-wrap items-center gap-3"
              >
                <span className="w-28 font-bold text-stone-900">
                  {label}
                </span>
                <input
                  type="text"
                  name="chatId"
                  defaultValue={current?.chatId ?? ''}
                  placeholder="-100..."
                  className="flex-1 rounded-lg border border-stone-200 px-2.5 py-1.5 font-mono"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white"
                >
                  저장
                </button>
              </form>
            );
          })}
        </div>
      )}

      {tab === 'payments' && isAdmin && (
        <PaymentProvidersTab
          onResult={(m, e) => {
            setMsg(m);
            setErr(e);
          }}
        />
      )}

      {tab === 'migration' && me.isSuperAdmin && (
        <MigrationTab
          onResult={(m, e) => {
            setMsg(m);
            setErr(e);
          }}
        />
      )}

      {tab === 'users' && isAdmin && (
        <UsersTab
          me={me}
          branches={branchesQ.data ?? []}
          onResult={(m, e) => {
            setMsg(m);
            setErr(e);
          }}
        />
      )}
    </section>
  );
}
