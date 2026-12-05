import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, BarChart3, Bell, CalendarDays, ClipboardList, LogOut, RefreshCw, Settings, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  useActivityFeed,
  useLogout,
  useMarkActivitySeen,
  useNotificationCounts,
  useNotificationItems,
  type AdminMe,
} from '../../api/queries';
import { broadcastLogout, onLogoutBroadcast } from '../../features/auth/logoutSync';
import { useAdminEvents, type SseStatus } from '../../features/notifications/useAdminEvents';
import { apiJson } from '../../features/settings/api';
import { useDialogLayer } from '../ui/useDialogLayer';

const SSE_LABEL: Record<SseStatus, { text: string; dot: string }> = {
  connecting: { text: '실시간 연결 중', dot: 'bg-amber-400' },
  connected: { text: '실시간 연결됨', dot: 'bg-emerald-500' },
  reconnecting: { text: '실시간 재연결 중', dot: 'bg-amber-500' },
  limited: { text: '실시간 연결 대기 — 탭이 너무 많거나 세션 확인 중입니다. 수동 새로고침을 사용하세요', dot: 'bg-red-500' },
};

const ROLE_LABEL: Record<AdminMe['role'], string> = {
  ADMIN: '최고관리자',
  MANAGER: '지점관리자',
  VIEWER: '열람전용',
};

export function AppShell({ me, children }: { me: AdminMe; children: ReactNode }) {
  const navigate = useNavigate();
  const logout = useLogout();
  const qc = useQueryClient();
  const sseStatus = useAdminEvents(true);
  const fetching = useIsFetching({ queryKey: ['admin'] }) > 0;

  // Another tab logged out (or got 401): drop this tab's cache and go to login.
  useEffect(
    () =>
      onLogoutBroadcast(() => {
        qc.clear();
        navigate('/login', { replace: true });
      }),
    [qc, navigate],
  );

  // ADMIN only: warn when the HQ reservation channel has no chat id (no HQ Telegram alerts are sent).
  const tgChannelsQuery = useQuery({
    queryKey: ['admin', 'ops', 'telegram-channels'],
    enabled: me.role === 'ADMIN',
    queryFn: () =>
      apiJson<Array<{ code: 'HQ' | 'ALERT'; chatId: string | null }>>('/admin/telegram-channels'),
  });
  const hqChannelMissing = tgChannelsQuery.data?.some((c) => c.code === 'HQ' && !c.chatId) ?? false;

  const [openMenu, setOpenMenu] = useState<'bell' | 'activity' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDialogLayer(openMenu !== null, () => setOpenMenu(null), { trap: false });

  const countsQuery = useNotificationCounts(true);
  const itemsQuery = useNotificationItems(undefined, openMenu === 'bell');
  const activityQuery = useActivityFeed(true);
  const markSeen = useMarkActivitySeen();

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [openMenu]);

  async function handleLogout() {
    await logout.mutateAsync();
    broadcastLogout();
    navigate('/login', { replace: true });
  }

  function toggleActivity() {
    const next = openMenu === 'activity' ? null : 'activity';
    setOpenMenu(next);
    if (next === 'activity' && (activityQuery.data?.unreadCount ?? 0) > 0) {
      markSeen.mutate();
    }
  }

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition sm:gap-2 sm:px-3.5 sm:text-sm ${
      isActive
        ? 'bg-[#8B2635] text-white'
        : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
    }`;

  const bellBadge = countsQuery.data?.totalBadgeCount ?? 0;
  const activityBadge = activityQuery.data?.unreadCount ?? 0;

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8F7F4]">
      <header className="sticky top-0 z-30 border-b border-[#E7E2DA] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
            <div className="flex shrink-0 items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B2635] text-sm font-bold text-white">
                W
              </span>
              <div className="leading-tight">
                <div className="text-sm font-bold text-stone-900 sm:text-base">왕비집 RMS</div>
                <div className="text-[11px] text-stone-500">관리자 콘솔</div>
              </div>
            </div>

            <nav className="flex flex-wrap items-center gap-1" aria-label="주 메뉴">
              <NavLink to="/reservations" className={navClass} data-testid="nav-reservations">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>예약 목록</span>
              </NavLink>
              <NavLink to="/calendar" className={navClass} data-testid="nav-calendar">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>캘린더</span>
              </NavLink>
              <NavLink to="/analytics" className={navClass} data-testid="nav-analytics">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">통계</span>
              </NavLink>
              <NavLink to="/settings" className={navClass} data-testid="nav-settings">
                <Settings className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">설정</span>
              </NavLink>
              {me.role === 'ADMIN' && (
                <NavLink to="/activity-logs" className={navClass} data-testid="nav-logs">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden md:inline">로그</span>
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3" ref={menuRef}>
            <button
              type="button"
              onClick={() => void qc.invalidateQueries({ queryKey: ['admin'] })}
              title={`${SSE_LABEL[sseStatus].text} · 새로고침`}
              aria-label={`새로고침 (${SSE_LABEL[sseStatus].text})`}
              data-testid="global-refresh-btn"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
            >
              <RefreshCw className={`h-4 w-4 ${fetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />
              <span
                data-testid="sse-status-dot"
                data-status={sseStatus}
                className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${SSE_LABEL[sseStatus].dot}`}
              />
            </button>
            {/* Activity feed button */}
            <div className="relative">
              <button
                type="button"
                onClick={toggleActivity}
                aria-label="예약 알림 피드"
                data-testid="activity-feed-btn"
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
              >
                <Activity className="h-4 w-4" />
                {activityBadge > 0 && (
                  <span className="absolute -top-1 -right-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
                    {activityBadge > 99 ? '99+' : activityBadge}
                  </span>
                )}
              </button>

              {openMenu === 'activity' && (
                <div className="absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-[#E7E2DA] bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between border-b border-stone-100 pb-2">
                    <span className="text-xs font-bold text-stone-900">예약 알림</span>
                    <span className="text-[11px] text-stone-500">최근 20건</span>
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto text-xs">
                    {!activityQuery.data?.items.length ? (
                      <p className="py-6 text-center text-stone-400">최근 예약 변동이 없습니다.</p>
                    ) : (
                      activityQuery.data.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            navigate(
                              item.reservationId ? `/reservations/${item.reservationId}` : '/reservations',
                            );
                          }}
                          className="block w-full rounded-lg border border-stone-100 px-2.5 py-2 text-left hover:bg-stone-50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-stone-900 truncate">
                              {item.summary}
                            </span>
                            <span className="shrink-0 text-[10px] text-stone-400">
                              {item.occurredAt.slice(11, 16)}
                            </span>
                          </div>
                          {item.branchNameKo && (
                            <div className="mt-0.5 text-[11px] text-stone-500">
                              {item.branchNameKo}
                            </div>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* GNB Issue Bell button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'bell' ? null : 'bell'))}
                aria-label="이슈 알림"
                data-testid="notification-bell-btn"
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
              >
                <Bell className="h-4 w-4" />
                {bellBadge > 0 && (
                  <span className="absolute -top-1 -right-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#8B2635] px-1 text-[10px] font-bold text-white">
                    {bellBadge > 99 ? '99+' : bellBadge}
                  </span>
                )}
              </button>

              {openMenu === 'bell' && (
                <div className="absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-[#E7E2DA] bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between border-b border-stone-100 pb-2">
                    <span className="text-xs font-bold text-stone-900">이슈 알림</span>
                    {countsQuery.data && (
                      <span className="text-[11px] text-stone-500">
                        반송 {countsQuery.data.counts.bouncedEmails} · 텔레그램{' '}
                        {countsQuery.data.counts.failedTelegram} · 임박{' '}
                        {countsQuery.data.counts.upcomingVisits}
                      </span>
                    )}
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto text-xs">
                    {itemsQuery.isLoading ? (
                      <p className="py-6 text-center text-stone-400">불러오는 중...</p>
                    ) : !itemsQuery.data?.length ? (
                      <p className="py-6 text-center text-stone-400">확인할 이슈가 없습니다.</p>
                    ) : (
                      itemsQuery.data.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            navigate(
                              item.reservationId ? `/reservations/${item.reservationId}` : '/reservations',
                            );
                          }}
                          className="block w-full rounded-lg border border-stone-100 px-2.5 py-2 text-left hover:bg-stone-50"
                        >
                          <div className="font-semibold text-stone-900">{item.summary}</div>
                          {item.branchNameKo && (
                            <div className="mt-0.5 text-[11px] text-stone-500">
                              {item.branchNameKo}
                            </div>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden text-right sm:block">
              <div className="text-xs font-bold text-stone-900" data-testid="admin-user-name">
                {me.name}
              </div>
              <div className="text-[11px] text-stone-500">
                {ROLE_LABEL[me.role]} · {me.branchIds.length}개 지점
              </div>
            </div>
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-700 sm:hidden">
              {ROLE_LABEL[me.role]}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={logout.isPending}
              data-testid="logout-btn"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">로그아웃</span>
            </button>
          </div>
        </div>
      </header>

      {hqChannelMissing && (
        <div role="alert" data-testid="telegram-missing-banner" className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-amber-900">
            <span>텔레그램 채널 미설정 — 본사 예약 채널이 비어 있어 본사 텔레그램 알림이 발송되지 않습니다</span>
            <Link to="/settings?tab=telegram" className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold">
              설정으로 이동
            </Link>
          </div>
        </div>
      )}

      {me.role !== 'ADMIN' && me.branchIds.length === 0 && (
        // Non-ADMIN with no branch sees empty lists everywhere; say why instead of looking like data loss.
        <div role="status" data-testid="no-branch-banner" className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto max-w-7xl px-4 py-2 text-xs font-medium text-amber-900">
            할당된 지점이 없습니다. 관리자에게 지점 권한을 요청하세요. 지점이 할당되기 전까지 예약·캘린더·통계가 비어 보입니다.
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
