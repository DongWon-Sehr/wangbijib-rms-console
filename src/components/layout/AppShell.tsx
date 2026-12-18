import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  Info,
  Power,
  ScrollText,
  Settings,
  TriangleAlert,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
// AGENTS.md "앱 버전": package.json is the single source of the console version.
import { version as consoleVersion } from '../../../package.json';
import {
  useActivityFeed,
  useClearNotifications,
  useDismissNotification,
  useLogout,
  useNotificationCounts,
  useNotificationItems,
  type AdminMe,
} from '../../api/queries';
import { API_BASE_URL } from '../../config/env';
import { broadcastLogout, onLogoutBroadcast } from '../../features/auth/logoutSync';
import { useAdminEvents, type SseStatus } from '../../features/notifications/useAdminEvents';
import { apiJson } from '../../features/settings/api';
import { roleLabel } from '../../features/auth/roles';
import { formatKstFeedTime } from '../../utils/kst';
import { ModalFrame } from '../ui/ModalFrame';
import { useDialogLayer } from '../ui/useDialogLayer';
import { Spinner } from '../ui/Spinner';

const SSE_LABEL: Record<SseStatus, { text: string; dot: string }> = {
  connecting: { text: '실시간 연결 중', dot: 'bg-amber-400' },
  connected: { text: '실시간 연결됨', dot: 'bg-emerald-500' },
  reconnecting: { text: '실시간 재연결 중', dot: 'bg-amber-500' },
  limited: { text: '실시간 연결 대기 — 탭이 너무 많거나 세션 확인 중입니다. 브라우저를 새로고침하세요', dot: 'bg-red-500' },
};

// Popups use fixed coordinates so they never clip inside the sticky top bar / sidebar, and must fit the viewport height.
const MENU_W = 320;
const NARROW = 640; // Tailwind `sm`
const SIDEBAR = 768; // Tailwind `md`: left sidebar GNB from here, top bar below
function menuPosition(anchor: HTMLElement): CSSProperties {
  const r = anchor.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  // Sidebar: open just outside the sidebar's right edge, level with the button.
  if (vw >= SIDEBAR) {
    const edge = anchor.closest('aside')?.getBoundingClientRect().right ?? r.right;
    return { top: r.top, left: edge + 8, width: MENU_W, maxHeight: `calc(100dvh - ${r.top + 8}px)` };
  }
  const top = r.bottom + 8;
  const maxHeight = `calc(100dvh - ${top + 8}px)`;
  // Narrow: full-width panel 8px from each edge. Otherwise right-aligned to the button, clamped into view.
  if (vw < NARROW) return { top, left: 8, right: 8, maxHeight };
  return { top, left: Math.min(Math.max(8, r.right - MENU_W), vw - 8 - MENU_W), width: MENU_W, maxHeight };
}

const COLLAPSE_KEY = 'console-gnb-collapsed';
const TITLE_COUNT = /^\(\d+\+?\) /;
// The 예약 알림 panel lists the latest 20; a larger unread count shows as `20+`.
const ACTIVITY_SHOWN = 20;

const CHANGE_BADGE: Record<'CREATED' | 'UPDATED' | 'CANCELLED', { text: string; cls: string }> = {
  CREATED: { text: '신규', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  UPDATED: { text: '변경', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  CANCELLED: { text: '취소', cls: 'border-rose-200 bg-rose-50 text-rose-800' },
};
// An unexpected changeType from a newer API must not crash the whole header.
const changeBadge = (t: string) => CHANGE_BADGE[t as keyof typeof CHANGE_BADGE] ?? CHANGE_BADGE.UPDATED;
const ISSUE_BADGE: Record<string, { text: string; cls: string }> = {
  bouncedEmails: { text: '반송', cls: 'border-rose-200 bg-rose-50 text-rose-800' },
  failedTelegram: { text: '텔레그램', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  unpaidDeposits: { text: '미결제', cls: 'border-orange-200 bg-orange-50 text-orange-800' },
  pendingApprovalUsers: { text: '승인 대기', cls: 'border-violet-200 bg-violet-50 text-violet-800' },
};
/**
 * Splits the API summary (`이메일 반송 — Name (email)`) into a title and a detail line; the badge already names the category.
 * Unknown shapes fall back to the whole text as the title.
 */
function issueLines(category: string, summary: string): [string, string] {
  const rest = summary.includes(' — ') ? summary.slice(summary.indexOf(' — ') + 3) : summary;
  // Optional ` · …` tail (unpaid deposit: deadline / staff contact) stays in the detail line.
  const m = /^(.*?) \(([^()]*)\)( · .*)?$/.exec(rest);
  if (!m) return [rest, ''];
  const tail = m[3] ?? '';
  // Telegram, unpaid deposit: `WBJ-XXXX (Name)` → name first, code as detail.
  return category === 'failedTelegram' || category === 'unpaidDeposits' ? [m[2]!, m[1]! + tail] : [m[1]!, m[2]! + tail];
}
const ACTOR_LABEL: Record<string, string> = { GUEST: '고객', ADMIN: '관리자', SYSTEM: '시스템', WEBHOOK: '결제' };

export function AppShell({ me, children }: { me: AdminMe; children: ReactNode }) {
  const navigate = useNavigate();
  // The mail template editor lays out list | editor | variables | preview side by side, so it gets the full width.
  const { pathname, search } = useLocation();
  const wide = pathname === '/settings' && new URLSearchParams(search).get('tab') === 'mail';
  // Bell items keep the list filters when opened over the list, so the list behind the drawer stays the same.
  const reservationLink = (id: string | null) => ({
    pathname: id ? `/reservations/${id}` : '/reservations',
    search: pathname.startsWith('/reservations') ? search : '',
  });
  const logout = useLogout();
  const qc = useQueryClient();
  const sseStatus = useAdminEvents(true);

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

  // The API version comes from its own package.json via GET /health (served at the API root, not under /api/v1).
  const apiVersionQuery = useQuery({
    queryKey: ['health', 'version'],
    staleTime: 300_000,
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL.replace(/\/api\/v1$/, '')}/health`);
      return ((await res.json()) as { data?: { version?: string } }).data?.version ?? null;
    },
  });
  const apiVersion = apiVersionQuery.data ? `v${apiVersionQuery.data}` : '확인 불가';
  const [versionPinned, setVersionPinned] = useState(false);
  const versionRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!versionPinned) return;
    const close = (e: MouseEvent) => {
      if (!versionRef.current?.contains(e.target as Node)) setVersionPinned(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [versionPinned]);

  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  function toggleCollapsed() {
    setOpenMenu(null);
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      return !c;
    });
  }

  const [openMenu, setOpenMenu] = useState<'bell' | 'activity' | null>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const menuRef = useRef<HTMLDivElement>(null);
  useDialogLayer(openMenu !== null, () => setOpenMenu(null), {
    trap: false,
    // The narrow panel covers the page, so the page behind must not scroll.
    lockScroll: openMenu !== null && document.documentElement.clientWidth < NARROW,
  });

  function toggleMenu(menu: 'bell' | 'activity', anchor: HTMLElement) {
    if (openMenu === menu) {
      setOpenMenu(null);
      return;
    }
    setMenuStyle(menuPosition(anchor));
    setOpenMenu(menu);
  }

  const countsQuery = useNotificationCounts(true);
  const itemsQuery = useNotificationItems(undefined, openMenu === 'bell');
  const activityQuery = useActivityFeed(true);
  const dismiss = useDismissNotification();
  const clearAll = useClearNotifications();
  const [clearConfirm, setClearConfirm] = useState<'items' | 'activity' | null>(null);
  const dismissFailed = dismiss.isError || clearAll.isError;

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    // Coordinates are measured once on open; rotation/resize would leave the panel misplaced.
    const onResize = () => setOpenMenu(null);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onResize);
    };
  }, [openMenu]);

  const [logoutConfirm, setLogoutConfirm] = useState(false);
  async function handleLogout() {
    await logout.mutateAsync();
    broadcastLogout();
    navigate('/login', { replace: true });
  }

  // One nav tree for both layouts: a horizontal scroller in the mobile top bar, a vertical list in the md+ sidebar.
  const navClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition sm:gap-2 sm:px-3.5 sm:text-sm md:w-full ${
      collapsed ? 'md:justify-center md:px-0' : ''
    } ${isActive ? 'bg-[#8B2635] text-white' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'}`;
  const label = (text: string) => <span className={collapsed ? 'md:sr-only' : ''}>{text}</span>;
  const iconBtn =
    'relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-50';

  const bellBadge = countsQuery.data?.totalBadgeCount ?? 0;
  // Unread 예약 알림 (not opened since the event). The API stops counting at 21, shown as `20+`.
  const activityUnread = activityQuery.data?.unreadCount ?? 0;
  const activityOver = activityUnread > ACTIVITY_SHOWN;
  const activityBadge = activityOver ? `${ACTIVITY_SHOWN}+` : String(activityUnread);

  // Tab title shows the same numbers as the two header badges: `(N) 왕비집 …` (`(N+)` past 20 예약 알림);
  // plain again at 0 and on logout/unmount.
  const alertTotal = bellBadge + Math.min(activityUnread, ACTIVITY_SHOWN);
  const alertLabel = `${alertTotal}${activityOver ? '+' : ''}`;
  useEffect(() => {
    const base = document.title.replace(TITLE_COUNT, '');
    document.title = alertTotal > 0 ? `(${alertLabel}) ${base}` : base;
  }, [alertTotal, alertLabel]);
  useEffect(() => () => void (document.title = document.title.replace(TITLE_COUNT, '')), []);

  const panelHeader = (title: string, feed: 'items' | 'activity', hasItems: boolean, note?: ReactNode) => (
    <div className="mb-2 border-b border-stone-100 pb-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-stone-900">{title}</span>
        <span className="flex items-center gap-2 text-xs text-stone-500">
          {note}
          {hasItems && (
            <button
              type="button"
              data-testid={`${feed}-clear-btn`}
              onClick={() => setClearConfirm(feed)}
              className="font-semibold text-stone-600 underline-offset-2 hover:text-stone-900 hover:underline"
            >
              전체 비우기
            </button>
          )}
        </span>
      </div>
      {dismissFailed && (
        <p role="alert" className="mt-1 text-xs text-rose-700">
          알림을 지우지 못했습니다. 다시 시도하세요.
        </p>
      )}
    </div>
  );
  const dismissBtn = (feed: 'items' | 'activity', id: string, label: string) => (
    <button
      type="button"
      aria-label={`${label} 알림 지우기`}
      title="지우기"
      data-testid={`${feed}-dismiss-btn`}
      disabled={dismiss.isPending}
      onClick={() => dismiss.mutate({ feed, id })}
      className="absolute top-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-700"
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8F7F4]">
      {/* No backdrop-filter at md+: it would make the sidebar the containing block of the fixed popups and clip them. */}
      <aside
        data-testid="gnb"
        data-collapsed={collapsed}
        className={`sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#E7E2DA] bg-white/95 px-4 py-3 backdrop-blur md:fixed md:bg-white md:backdrop-blur-none md:inset-y-0 md:left-0 md:flex-col md:flex-nowrap md:items-stretch md:gap-y-3 md:overflow-y-auto md:border-r md:border-b-0 md:px-3 md:py-4 ${
          collapsed ? 'md:w-16 md:px-2' : 'md:w-60'
        }`}
      >
        <div className={`order-1 flex min-w-0 flex-1 items-center gap-2 md:order-none md:flex-none ${collapsed ? 'md:justify-center' : ''}`}>
          <Link to="/" data-testid="gnb-home-logo" aria-label="홈으로" className="min-w-0 shrink-0 md:shrink">
            <img src="/brand/wangbijib-logo.png" alt="" className="h-7 w-auto max-w-full object-contain" />
          </Link>
          <div className={`leading-tight ${collapsed ? 'md:hidden' : ''}`}>
            <Link to="/" data-testid="gnb-home-title" className="block text-sm font-bold text-stone-900 hover:text-[#8B2635] sm:text-base">
              왕비집 RMS
            </Link>
            <div className="text-[11px] text-stone-500">
              관리자 콘솔{' '}
              <span ref={versionRef} className="group relative inline-flex items-center gap-1 align-middle">
                <span data-testid="app-version" className="font-mono text-stone-400">
                  v{consoleVersion}
                </span>
                {/* Hover or focus shows the tip; a click pins it until a click elsewhere. */}
                <button
                  type="button"
                  data-testid="app-version-info"
                  aria-label="버전 정보"
                  aria-expanded={versionPinned}
                  aria-describedby="app-version-tip"
                  onClick={() => setVersionPinned((v) => !v)}
                  className="text-stone-400 hover:text-stone-600"
                >
                  <Info className="h-3 w-3" aria-hidden="true" />
                </button>
                <span
                  id="app-version-tip"
                  role="tooltip"
                  data-testid="app-version-tip"
                  className={`absolute left-0 top-full z-40 mt-1 whitespace-nowrap rounded-lg bg-stone-900 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-white shadow-lg ${
                    versionPinned ? 'block' : 'hidden group-focus-within:block group-hover:block'
                  }`}
                >
                  UI v{consoleVersion}
                  <br />
                  API {apiVersion}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className={`order-2 flex items-center gap-2 md:order-none ${collapsed ? 'md:flex-col' : ''}`} ref={menuRef}>
            {/* Screens update by push (SSE); only a broken connection is surfaced. */}
            {sseStatus !== 'connected' && (
              <span
                role="status"
                title={SSE_LABEL[sseStatus].text}
                aria-label={SSE_LABEL[sseStatus].text}
                data-testid="sse-status-dot"
                data-status={sseStatus}
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${SSE_LABEL[sseStatus].dot}`}
              />
            )}
            {/* Activity feed button */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => toggleMenu('activity', e.currentTarget)}
                aria-label="예약 알림 피드"
                data-testid="activity-feed-btn"
                className={iconBtn}
              >
                <Bell className="h-4 w-4" />
                {activityUnread > 0 && (
                  <span
                    data-testid="activity-badge"
                    className="absolute -top-1 -right-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white"
                  >
                    {activityBadge}
                  </span>
                )}
              </button>

              {openMenu === 'activity' && (
                <div
                  data-testid="activity-panel"
                  style={menuStyle}
                  className="fixed z-50 flex flex-col rounded-2xl border border-[#E7E2DA] bg-white p-3 shadow-xl"
                >
                  {panelHeader('예약 알림', 'activity', !!activityQuery.data?.items.length, '최근 20건')}
                  <div className="min-h-0 space-y-1.5 overflow-y-auto overscroll-contain text-xs sm:max-h-72">
                    {!activityQuery.data?.items.length ? (
                      <p className="py-6 text-center text-stone-400">최근 예약 변동이 없습니다.</p>
                    ) : (
                      activityQuery.data.items.map((item) => (
                        <div key={item.id} className="relative" data-testid="activity-item" data-read={item.isRead}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            navigate(reservationLink(item.reservationId));
                          }}
                          className={`block w-full rounded-lg border border-stone-100 py-2 pr-8 pl-2.5 text-left hover:bg-stone-50 ${
                            item.isRead ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {!item.isRead && (
                              <span
                                data-testid="activity-unread-dot"
                                role="img"
                                aria-label="읽지 않음"
                                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-600"
                              />
                            )}
                            <span
                              data-testid="activity-change-badge"
                              className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-px text-xs font-bold ${changeBadge(item.changeType).cls}`}
                            >
                              {changeBadge(item.changeType).text}
                            </span>
                            <span className="min-w-0 flex-1 text-[13px] font-semibold break-words text-stone-900 sm:text-sm">
                              {item.summary}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-stone-500">
                            <span className="truncate">
                              {[ACTOR_LABEL[item.actorType] ?? item.actorType, item.branchNameKo].filter(Boolean).join(' · ')}
                            </span>
                            <time dateTime={item.occurredAt} data-testid="activity-time" className="shrink-0 tabular-nums">
                              {formatKstFeedTime(item.occurredAt)}
                            </time>
                          </div>
                        </button>
                        {dismissBtn('activity', item.id, item.summary)}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* GNB 시스템 알림 (bell) button */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => toggleMenu('bell', e.currentTarget)}
                aria-label="시스템 알림"
                data-testid="notification-bell-btn"
                className={iconBtn}
              >
                <TriangleAlert className="h-4 w-4" />
                {bellBadge > 0 && (
                  <span className="absolute -top-1 -right-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#8B2635] px-1 text-[10px] font-bold text-white">
                    {bellBadge > 99 ? '99+' : bellBadge}
                  </span>
                )}
              </button>

              {openMenu === 'bell' && (
                <div
                  data-testid="notification-panel"
                  style={menuStyle}
                  className="fixed z-50 flex flex-col rounded-2xl border border-[#E7E2DA] bg-white p-3 shadow-xl"
                >
                  {panelHeader('시스템 알림', 'items', !!itemsQuery.data?.length, bellBadge > 0 ? `${bellBadge}건` : undefined)}
                  <div className="min-h-0 space-y-1.5 overflow-y-auto overscroll-contain text-xs sm:max-h-72">
                    {itemsQuery.isLoading ? (
                      <Spinner className="py-6" />
                    ) : !itemsQuery.data?.length ? (
                      <p className="py-6 text-center text-stone-400">확인할 시스템 알림이 없습니다.</p>
                    ) : (
                      itemsQuery.data.map((item) => {
                        const badge = ISSUE_BADGE[item.category] ?? { text: '알림', cls: 'border-stone-200 bg-stone-50 text-stone-700' };
                        const [title, detail] = issueLines(item.category, item.summary);
                        const sub = [detail, item.branchNameKo?.replace(/^왕비집\s*/, '')].filter(Boolean).join(' · ');
                        return (
                          <div key={item.id} className="relative">
                          <button
                            type="button"
                            title={item.summary}
                            data-testid="issue-item"
                            onClick={() => {
                              setOpenMenu(null);
                              navigate(
                                item.category === 'pendingApprovalUsers'
                                  ? '/settings?tab=users&status=PENDING'
                                  : reservationLink(item.reservationId),
                              );
                            }}
                            className="flex w-full items-center gap-2.5 rounded-lg border border-stone-100 py-2 pr-8 pl-2.5 text-left hover:bg-stone-50"
                          >
                            <span
                              data-testid="issue-badge"
                              className={`w-[4.25rem] shrink-0 rounded-md border px-1 py-0.5 text-center text-[11px] font-bold ${badge.cls}`}
                            >
                              {badge.text}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold text-stone-900">{title}</span>
                              {sub && <span className="mt-0.5 block truncate text-xs text-stone-500">{sub}</span>}
                            </span>
                          </button>
                          {dismissBtn('items', item.id, title)}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

          </div>

        <nav
          className="order-4 -mx-1 flex w-full items-center gap-1 overflow-x-auto px-1 md:order-none md:mx-0 md:flex-1 md:flex-col md:items-stretch md:overflow-visible md:px-0"
          aria-label="주 메뉴"
        >
          <NavLink to="/reservations" className={navClass} data-testid="nav-reservations" title="예약 목록">
            <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label('예약 목록')}
          </NavLink>
          <NavLink to="/calendar" className={navClass} data-testid="nav-calendar" title="캘린더">
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label('캘린더')}
          </NavLink>
          <NavLink to="/analytics" className={navClass} data-testid="nav-analytics" title="통계">
            <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label('통계')}
          </NavLink>
          {me.role === 'ADMIN' && (
            <NavLink to="/activity-logs" className={navClass} data-testid="nav-logs" title="로그">
              <ScrollText className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label('로그')}
            </NavLink>
          )}
          {/* Settings and account sit at the bottom of the sidebar. */}
          <div className="hidden md:block md:flex-1" aria-hidden="true" />
          <NavLink to="/settings" className={navClass} data-testid="nav-settings" title="설정">
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label('설정')}
          </NavLink>
          <NavLink to="/account" className={navClass} data-testid="nav-account" title="계정 설정">
            <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label('계정 설정')}
          </NavLink>
        </nav>

        <div className="order-3 md:order-none md:border-t md:border-stone-100 md:pt-3">
          {!collapsed && (
            <div className="mb-2 hidden px-1 md:block">
              <div className="truncate text-xs font-bold text-stone-900" data-testid="admin-user-name">
                {me.name}
              </div>
              <div className="text-[11px] text-stone-500">
                {roleLabel(me.role, me.isSuperAdmin)} · {me.branchIds.length}개 지점
              </div>
            </div>
          )}
          <div className={`flex gap-1.5 ${collapsed ? 'flex-col items-center' : 'items-center'}`}>
            <button
              type="button"
              onClick={() => setLogoutConfirm(true)}
              disabled={logout.isPending}
              data-testid="logout-btn"
              title="로그아웃"
              aria-label="로그아웃"
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50 md:min-h-9 ${
                collapsed ? 'md:w-10 md:px-0' : 'md:flex-1'
              }`}
            >
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              <span className={`hidden sm:inline ${collapsed ? 'md:hidden' : ''}`}>로그아웃</span>
            </button>
            <button
              type="button"
              onClick={toggleCollapsed}
              data-testid="gnb-collapse-btn"
              aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
              aria-expanded={!collapsed}
              title={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
              className="hidden h-9 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 md:inline-flex"
            >
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>

      {logoutConfirm && (
        <ModalFrame title="로그아웃" onClose={() => setLogoutConfirm(false)} busy={logout.isPending} testId="logout-confirm-dialog">
          <p className="text-stone-700">로그아웃하시겠습니까? 열려 있는 다른 탭도 함께 로그아웃됩니다.</p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={logout.isPending}
              onClick={() => setLogoutConfirm(false)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={logout.isPending}
              onClick={() => void handleLogout()}
              data-testid="logout-confirm-btn"
              className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
            >
              {logout.isPending ? '로그아웃 중...' : '로그아웃'}
            </button>
          </div>
        </ModalFrame>
      )}

      {clearConfirm && (
        <ModalFrame title="전체 비우기" onClose={() => setClearConfirm(null)} busy={clearAll.isPending} testId="notification-clear-dialog">
          <p className="text-stone-700">
            {clearConfirm === 'items' ? '시스템 알림' : '예약 알림'}을 모두 비우시겠습니까? 내 화면에서만 지워지며, 이후 새 알림은 다시 표시됩니다.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={clearAll.isPending}
              onClick={() => setClearConfirm(null)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={clearAll.isPending}
              data-testid="notification-clear-confirm-btn"
              onClick={() => clearAll.mutate(clearConfirm, { onSuccess: () => setClearConfirm(null) })}
              className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
            >
              {clearAll.isPending ? '비우는 중...' : '비우기'}
            </button>
          </div>
        </ModalFrame>
      )}

      <div className={collapsed ? 'md:pl-16' : 'md:pl-60'}>
      {hqChannelMissing && (
        <div role="alert" data-testid="telegram-missing-banner" className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-amber-900">
            <span>텔레그램 채널 미설정 — 통합 예약알림 채널이 비어 있어 통합 예약알림 텔레그램이 발송되지 않습니다</span>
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

      <main className={`mx-auto px-4 py-6 ${wide ? 'max-w-[1920px]' : 'max-w-7xl'}`}>{children}</main>
      </div>
    </div>
  );
}
