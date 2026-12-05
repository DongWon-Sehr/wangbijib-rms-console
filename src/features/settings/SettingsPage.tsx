import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Settings } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AdminMe } from '../../api/queries';
import { useCan } from '../auth/useCan';
import { apiJson } from './api';
import { OperatingHoursEditor } from './OperatingHoursEditor';
import type { OperatingHour } from './operatingHours';
import { SlotsTab } from './SlotsTab';

type Tab = 'slots' | 'branches' | 'mail' | 'holidays' | 'telegram' | 'users';
const TABS: Array<{ id: Tab; label: string; adminOnly?: boolean }> = [
  { id: 'slots', label: '슬롯 관리' },
  { id: 'branches', label: '지점 · 영업시간' },
  { id: 'mail', label: '메일 템플릿' },
  { id: 'holidays', label: '공휴일' },
  { id: 'telegram', label: '텔레그램 채널', adminOnly: true },
  { id: 'users', label: '사용자 승인', adminOnly: true },
];

export function SettingsPage({ me }: { me: AdminMe }) {
  const isAdmin = me.role === 'ADMIN';
  const can = useCan(me);
  // VIEWER sees every non-admin tab read-only; edits need MANAGER+ on that branch (console-spec 2.2).
  const canEditBranch = (branchId: string) => can.isManagerOrAbove && can.canAccessBranch(branchId);
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const visibleTabs = TABS.filter((t) => !t.adminOnly || isAdmin);
  const tab: Tab = visibleTabs.find((t) => t.id === params.get('tab'))?.id ?? 'slots';
  const setTab = (next: Tab) => setParams({ tab: next });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Branch edit state
  const branchesQ = useQuery({
    queryKey: ['admin', 'ops', 'branches'],
    enabled: tab === 'branches' || tab === 'users' || tab === 'slots',
    queryFn: () =>
      apiJson<
        Array<{
          id: string;
          slug: string;
          nameI18n: { ko: string; en: string };
          bookingMode: string;
          maxPax: number;
          bookingCutoffHours: number;
          maxAdvanceDays: number;
          holidayUsesSundayHours: boolean;
          googleMapLink: string | null;
          googleMapEmbedUrl: string | null;
          telegramChatId?: string | null;
          operatingHours?: OperatingHour[];
        }>
      >('/admin/branches'),
  });

  // Holidays state
  const [holidayYear, setHolidayYear] = useState(() => new Date().getFullYear());
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const holidaysQ = useQuery({
    queryKey: ['admin', 'ops', 'holidays', holidayYear],
    enabled: tab === 'holidays',
    queryFn: () =>
      apiJson<Array<{ holidayDate: string; name: string; source: string; isActive: boolean }>>(
        `/admin/holidays?year=${holidayYear}`,
      ),
  });

  // Templates state
  const [tplName, setTplName] = useState('');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [tplAlt, setTplAlt] = useState(false);
  const templatesQ = useQuery({
    queryKey: ['admin', 'ops', 'templates'],
    enabled: tab === 'mail',
    queryFn: () =>
      apiJson<
        Array<{
          id: string;
          name: string;
          locale: string;
          subject: string;
          requiresAltBranch: boolean;
          isActive: boolean;
        }>
      >('/admin/mail-templates'),
  });

  // Telegram channels state
  const tgQ = useQuery({
    queryKey: ['admin', 'ops', 'telegram-channels'],
    enabled: tab === 'telegram' && isAdmin,
    queryFn: () =>
      apiJson<Array<{ code: 'HQ' | 'ALERT'; chatId: string | null; updatedAt: string }>>(
        '/admin/telegram-channels',
      ),
  });

  // Users state
  const usersQ = useQuery({
    queryKey: ['admin', 'ops', 'users'],
    enabled: tab === 'users' && isAdmin,
    queryFn: () =>
      apiJson<
        Array<{
          id: string;
          email: string | null;
          name: string;
          role: 'ADMIN' | 'MANAGER' | 'VIEWER';
          approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISABLED';
          branchIds: string[];
        }>
      >('/admin/users'),
  });

  async function runAction(fn: () => Promise<void>, successMsg: string) {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(successMsg);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '요청 실패');
    }
  }

  return (
    <section className="space-y-4">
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
                onClick={() => {
                  setTab(t.id);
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

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {err}
        </div>
      )}

      {tab === 'slots' && (
        <SlotsTab
          me={me}
          branches={branchesQ.data ?? []}
          onResult={(m, e) => {
            setMsg(m);
            setErr(e);
          }}
        />
      )}

      {/* Branches tab */}
      {tab === 'branches' && (
        <div className="space-y-3">
          {(branchesQ.data ?? []).map((b) => (
            <form
              key={b.id}
              data-testid={`branch-form-${b.id}`}
              onSubmit={(e) => {
                e.preventDefault();
                if (!canEditBranch(b.id)) return setErr('이 지점을 수정할 권한이 없습니다.');
                const fd = new FormData(e.currentTarget);
                void runAction(async () => {
                  await apiJson(`/admin/branches/${b.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      bookingMode: String(fd.get('bookingMode')),
                      maxPax: Number(fd.get('maxPax')),
                      bookingCutoffHours: Number(fd.get('bookingCutoffHours')),
                      maxAdvanceDays: Number(fd.get('maxAdvanceDays')),
                      holidayUsesSundayHours: fd.get('holidayUsesSundayHours') === 'on',
                      googleMapEmbedUrl: String(fd.get('googleMapEmbedUrl') || '').trim() || null,
                      ...(isAdmin
                        ? { telegramChatId: String(fd.get('telegramChatId') || '').trim() || null }
                        : {}),
                    }),
                  });
                  await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'branches'] });
                }, `${b.nameI18n.ko} 설정을 저장했습니다.`);
              }}
              className="rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs"
            >
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <span className="text-sm font-bold text-stone-900">{b.nameI18n.ko}</span>
                  <span className="ml-2 font-mono text-stone-400">{b.slug}</span>
                </div>
                {canEditBranch(b.id) ? (
                  <button
                    type="submit"
                    className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#731F2B]"
                  >
                    저장
                  </button>
                ) : (
                  <span className="rounded bg-stone-100 px-2 py-1 text-[11px] text-stone-500">읽기 전용</span>
                )}
              </div>
              <fieldset disabled={!canEditBranch(b.id)} className="grid gap-3 disabled:opacity-80 sm:grid-cols-4">
                <label className="space-y-1">
                  <span className="text-stone-500">운영 모드</span>
                  <select
                    name="bookingMode"
                    defaultValue={b.bookingMode}
                    className="w-full rounded-lg border border-stone-200 px-2 py-1.5"
                  >
                    <option value="ONLINE">ONLINE</option>
                    <option value="WALK_IN_ONLY">WALK_IN_ONLY</option>
                    <option value="HIDDEN">HIDDEN</option>
                  </select>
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
                <label className="space-y-1">
                  <span className="text-stone-500">예약 마감 (시간 전)</span>
                  <input
                    type="number"
                    name="bookingCutoffHours"
                    defaultValue={b.bookingCutoffHours}
                    className="w-full rounded-lg border border-stone-200 px-2 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-500">사전예약 최대일</span>
                  <input
                    type="number"
                    name="maxAdvanceDays"
                    defaultValue={b.maxAdvanceDays}
                    className="w-full rounded-lg border border-stone-200 px-2 py-1.5"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-500">Google Maps Embed URL</span>
                  <input
                    type="text"
                    name="googleMapEmbedUrl"
                    defaultValue={b.googleMapEmbedUrl ?? ''}
                    placeholder="https://www.google.com/maps/embed?pb=..."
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
                  <input
                    type="checkbox"
                    name="holidayUsesSundayHours"
                    defaultChecked={b.holidayUsesSundayHours}
                    className="h-4 w-4 accent-[#8B2635]"
                  />
                  <span>공휴일 일요일 영업시간 적용</span>
                </label>
              </fieldset>
              <OperatingHoursEditor
                branchId={b.id}
                branchName={b.nameI18n.ko}
                hours={b.operatingHours}
                canEdit={canEditBranch(b.id)}
                onResult={(m, e) => {
                  setMsg(m);
                  setErr(e);
                }}
              />
            </form>
          ))}
        </div>
      )}

      {/* Templates tab */}
      {tab === 'mail' && (
        <div className="space-y-4">
          {can.isManagerOrAbove && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                await apiJson('/admin/mail-templates', {
                  method: 'POST',
                  body: JSON.stringify({
                    name: tplName,
                    locale: 'en',
                    subject: tplSubject,
                    bodyHtml: tplBody,
                    requiresAltBranch: tplAlt,
                  }),
                });
                setTplName('');
                setTplSubject('');
                setTplBody('');
                setTplAlt(false);
                await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'templates'] });
              }, '메일 템플릿을 등록했습니다.');
            }}
            className="space-y-3 rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs"
          >
            <p className="font-bold text-stone-900">새 수동 메일 템플릿 추가</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="템플릿 이름 (예: 대체 지점 안내)"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                className="rounded-lg border border-stone-200 px-2.5 py-2"
              />
              <input
                required
                placeholder="메일 제목 ([[customer_name]] 등 변수 지원)"
                value={tplSubject}
                onChange={(e) => setTplSubject(e.target.value)}
                className="rounded-lg border border-stone-200 px-2.5 py-2"
              />
            </div>
            <textarea
              required
              rows={3}
              placeholder="HTML 본문 (예: <p>Dear [[customer_name]], ...</p>)"
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              className="w-full rounded-lg border border-stone-200 px-2.5 py-2 font-mono"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={tplAlt}
                  onChange={(e) => setTplAlt(e.target.checked)}
                  className="accent-[#8B2635]"
                />
                <span>대체 지점 선택 필수 (`requiresAltBranch`)</span>
              </label>
              <button
                type="submit"
                className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white"
              >
                등록
              </button>
            </div>
          </form>
          )}

          <div className="space-y-2">
            {(templatesQ.data ?? []).map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-xl border border-[#E7E2DA] bg-white px-4 py-3 text-xs"
              >
                <div>
                  <div className="font-bold text-stone-900">
                    {t.name}{' '}
                    <span className="font-mono text-[10px] text-stone-400">({t.locale})</span>
                  </div>
                  <div className="text-stone-500">{t.subject}</div>
                </div>
                {can.isManagerOrAbove && (
                <button
                  type="button"
                  onClick={() =>
                    void runAction(async () => {
                      await apiJson(`/admin/mail-templates/${t.id}`, { method: 'DELETE' });
                      await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'templates'] });
                    }, '템플릿을 삭제했습니다.')
                  }
                  className="rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                >
                  삭제
                </button>
                )}
              </div>
            ))}
          </div>
        </div>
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
                    const res = await apiJson<{ syncedCount: number }>('/admin/holidays/sync', {
                      method: 'POST',
                      body: JSON.stringify({ year: holidayYear }),
                    });
                    await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'holidays'] });
                    setMsg(`${holidayYear}년 공휴일 ${res.syncedCount}건을 동기화했습니다.`);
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
                className="rounded-lg border border-stone-200 px-2 py-1.5"
              />
              <input
                type="text"
                placeholder="수동 공휴일명"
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
                  <span className="ml-2 text-stone-700">{h.name}</span>
                  <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">
                    {h.source}
                  </span>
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
                  }, `${code} 텔레그램 채널을 저장했습니다.`);
                }}
                className="flex flex-wrap items-center gap-3"
              >
                <span className="w-28 font-bold text-stone-900">
                  {code === 'HQ' ? '본사 예약 (HQ)' : '본사 알림 (ALERT)'}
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

      {/* Users tab */}
      {tab === 'users' && isAdmin && (
        <div className="space-y-2.5">
          {(usersQ.data ?? []).map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs"
            >
              <div>
                <div className="font-bold text-stone-900">
                  {u.name}{' '}
                  <span className="font-normal text-stone-500">({u.email ?? '이메일 없음'})</span>
                </div>
                <div className="mt-0.5 text-[11px] text-stone-500">
                  역할: <strong>{u.role}</strong> · 상태: <strong>{u.approvalStatus}</strong> ·
                  할당 지점 {u.branchIds.length}개
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {u.approvalStatus !== 'APPROVED' && (
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(async () => {
                        await apiJson(`/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ approvalStatus: 'APPROVED', role: 'MANAGER' }),
                        });
                        await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'users'] });
                      }, `${u.name} 계정을 승인했습니다.`)
                    }
                    className="rounded-lg bg-emerald-700 px-2.5 py-1.5 font-semibold text-white"
                  >
                    승인 (MANAGER)
                  </button>
                )}
                {u.approvalStatus === 'PENDING' && (
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(async () => {
                        await apiJson(`/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ approvalStatus: 'REJECTED' }),
                        });
                        await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'users'] });
                      }, `${u.name} 계정을 거절했습니다.`)
                    }
                    className="rounded-lg border border-rose-200 px-2.5 py-1.5 font-semibold text-rose-700"
                  >
                    거절
                  </button>
                )}
                {u.approvalStatus === 'APPROVED' && u.id !== me.id && (
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(async () => {
                        await apiJson(`/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ approvalStatus: 'DISABLED' }),
                        });
                        await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'users'] });
                      }, `${u.name} 계정을 비활성화했습니다.`)
                    }
                    className="rounded-lg border border-stone-300 px-2.5 py-1.5 font-semibold text-stone-700"
                  >
                    비활성화
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
