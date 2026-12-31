import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  BellOff,
  BellRing,
  CircleUser,
  CalendarDays,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  Download,
  FlaskConical,
  History,
  Info,
  Menu,
  Power,
  Settings,
  TriangleAlert,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
// AGENTS.md "앱 버전": package.json is the single source of the console version.
import { version as consoleVersion } from '../../../package.json';
import {
  useActivityFeed,
  useClearNotifications,
  useMarkAllReservationsRead,
  useDismissNotification,
  useLogout,
  useNotificationCounts,
  useNotificationItems,
  type AdminMe,
} from '../../api/queries';
import { API_BASE_URL } from '../../config/env';
import { broadcastLogout, onLogoutBroadcast } from '../../features/auth/logoutSync';
import { useAdminEvents, type SseStatus } from '../../features/notifications/useAdminEvents';
import { setAppBadge, usePush } from '../../features/notifications/usePush';
import { BanknotesIcon } from '../ui/BanknotesIcon';
import { exitMotion, leaveMs, menuMotion, motionOff, spring } from '../ui/motion';
import { apiJson } from '../../features/settings/api';
import { roleLabel } from '../../features/auth/roles';
import { TestModeBanner, TestModeDialog } from '../../features/auth/TestMode';
import { InstallAppDialog } from '../../features/install/InstallAppDialog';
import { useInstallApp } from '../../features/install/installApp';
import { visibleSettingsTabs } from '../../features/settings/tabs';
import { formatKstFeedTime } from '../../utils/kst';
import { ModalFrame } from '../ui/ModalFrame';
import { useDialogLayer } from '../ui/useDialogLayer';
import { Spinner } from '../ui/Spinner';
import { shortBranchName } from '../../utils/branchName';

const SSE_LABEL: Record<SseStatus, { text: string; dot: string }> = {
  connecting: { text: '실시간 연결 중', dot: 'bg-amber-400' },
  connected: { text: '실시간 연결됨', dot: 'bg-emerald-500' },
  reconnecting: { text: '실시간 재연결 중', dot: 'bg-amber-500' },
  limited: { text: '실시간 연결 대기 — 탭이 너무 많거나 세션 확인 중입니다. 브라우저를 새로고침하세요', dot: 'bg-red-500' },
};

// Popups use fixed coordinates so they never clip inside the sticky top bar / sidebar, and must fit the viewport height.
const MENU_W = 320;
const MY_W = 240;
const NARROW = 640; // Tailwind `sm`
const SIDEBAR = 768; // Tailwind `md`: left sidebar GNB from here, top bar below
function menuPosition(anchor: HTMLElement, w = MENU_W): CSSProperties {
  const r = anchor.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const top = r.bottom + 8;
  const maxHeight = `calc(100dvh - ${top + 8}px)`;
  // Narrow: full-width panel 8px from each edge. Otherwise right-aligned to the button, clamped into view.
  if (vw < NARROW && w === MENU_W) return { top, left: 8, right: 8, maxHeight };
  return { top, left: Math.min(Math.max(8, r.right - w), vw - 8 - w), width: w, maxHeight };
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
  // Page content fades in when the section or a settings/stats tab changes (opacity only: a transform would re-anchor
  // fixed overlays inside). Not on /reservations/:id: the list stays put behind the drawer.
  const mainRef = useRef<HTMLElement>(null);
  const [, top, sub] = pathname.split('/');
  const section = top === 'settings' || top === 'stats' ? `${top}/${sub}` : top;
  // Layout effect: starts before the first paint, so new content never shows for a frame and then blinks out.
  useLayoutEffect(() => {
    if (!motionOff()) mainRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], spring('smooth'));
  }, [section]);
  // Reservation list, settlements: wide tables (all columns fit without a horizontal scroll on wide screens).
  const wide = pathname === '/settings/mail' || pathname === '/settlements' || /^\/reservations(\/|$)/.test(pathname);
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
    setHoverOpen(false);
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      return !c;
    });
  }

  // Below md the GNB is a left drawer opened from the top bar's menu button (console-spec 3.1).
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useDialogLayer(drawerOpen, () => setDrawerOpen(false));
  useEffect(() => {
    if (!drawerOpen) return;
    const onResize = () => document.documentElement.clientWidth >= SIDEBAR && setDrawerOpen(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawerOpen]);

  // A collapsed rail opens over the content while hovered or focused; a short delay stops flicker on pass-overs.
  const [hoverOpen, setHoverOpen] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function setHover(open: boolean, delay = 150) {
    clearTimeout(hoverTimer.current);
    if (!collapsed) return;
    hoverTimer.current = setTimeout(() => setHoverOpen(open), delay);
  }
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  // Icon-only rail (md+ only: every `rail` style is md-prefixed, the mobile drawer is always full).
  const rail = collapsed && !hoverOpen;

  // Left-nav group with a submenu (시스템 설정): opens on entering its pages; the row toggles it.
  // 통계 is a plain link: its only page is 예약현황 통계 (해외 카드 결제 removed 2026.12.26).
  // VIEWER sees only 예약 목록·캘린더: no 통계, no 정산 (API 403 too).
  const showStats = me.role !== 'VIEWER';
  const groups = [
    {
      id: 'settings',
      base: '/settings',
      label: '시스템 설정',
      icon: Settings,
      testId: 'nav-settings',
      items: visibleSettingsTabs(me).map((t) => ({ to: `/settings/${t.id}`, label: t.label, testId: `settings-tab-${t.id}` })),
    },
  ] as const;
  const inGroup = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  // Phone tab bar: the same sections as the left menu but 정산 (PC only); a group tab opens its first visible sub-page.
  const tabs = [
    { base: '/reservations', to: '/reservations', label: '예약 목록', icon: ClipboardList, testId: 'tab-reservations' },
    { base: '/calendar', to: '/calendar', label: '캘린더', icon: CalendarDays, testId: 'tab-calendar' },
    ...(showStats ? [{ base: '/stats', to: '/stats/reservations', label: '통계', icon: BarChart3, testId: 'tab-stats' }] : []),
    ...(me.role === 'ADMIN'
      ? [{ base: '/activity-logs', to: '/activity-logs', label: '로그', icon: History, testId: 'tab-logs' }]
      : []),
    ...groups
      .filter((g) => g.id === 'settings' && g.items.length > 0)
      .map((g) => ({ base: g.base, to: g.items[0]!.to, label: g.label, icon: g.icon, testId: 'tab-settings' })),
  ];
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(groups.map((g) => [g.id, inGroup(g.base)])),
  );
  const activeGroup = groups.find((g) => inGroup(g.base))?.id;
  useEffect(() => {
    if (activeGroup) setOpenGroups((o) => (o[activeGroup] ? o : { ...o, [activeGroup]: true }));
  }, [activeGroup]);
  function onGroupClick(id: string) {
    // A parent row never navigates (owner, 2026-12-18): only its submenu items do.
    // On the collapsed desktop rail a click widens the rail at once (as hover would) and shows the submenu.
    // Not gated on `collapsed` otherwise: that desktop state also applied in the mobile drawer and blocked the toggle there.
    if (rail && window.matchMedia(`(min-width: ${SIDEBAR}px)`).matches) {
      setHover(true, 0);
      setOpenGroups((o) => ({ ...o, [id]: true }));
    } else setOpenGroups((o) => ({ ...o, [id]: !o[id] }));
  }


  const [openMenu, setOpenMenu] = useState<'bell' | 'activity' | 'my' | null>(null);
  const myBtnRef = useRef<HTMLButtonElement>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const menuRef = useRef<HTMLDivElement>(null);
  useDialogLayer(openMenu !== null, () => {
    // Esc on the My menu hands focus back to its button.
    if (openMenu === 'my') myBtnRef.current?.focus();
    setOpenMenu(null);
  }, {
    trap: false,
    // The narrow panel covers the page, so the page behind must not scroll.
    lockScroll: openMenu !== null && document.documentElement.clientWidth < NARROW,
  });

  // My menu: focus the first item on open; ↑/↓ move between items.
  useEffect(() => {
    if (openMenu === 'my') document.querySelector<HTMLElement>('#my-menu [role="menuitem"]')?.focus();
  }, [openMenu]);
  function onMyMenuKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }

  function toggleMenu(menu: 'bell' | 'activity' | 'my', anchor: HTMLElement) {
    if (openMenu === menu) {
      setOpenMenu(null);
      return;
    }
    // One header popover at a time (예약 알림 · 시스템 알림 · My): switching closes the open one at once, without its
    // shrink-out copy, so the two never show together (owner, 2026-12-23).
    menuRef.current?.querySelectorAll('.motion-menu').forEach((el) => el.setAttribute('data-instant-exit', ''));
    setMenuStyle(menuPosition(anchor, menu === 'my' ? MY_W : MENU_W));
    setOpenMenu(menu);
  }

  const countsQuery = useNotificationCounts(true);
  const bellCount = countsQuery.data?.totalBadgeCount ?? 0;
  // Loaded ahead while there is something to show, so the panel opens with its list instead of a spinner.
  const itemsQuery = useNotificationItems(undefined, openMenu === 'bell' || bellCount > 0);
  const activityQuery = useActivityFeed(true);
  const dismiss = useDismissNotification();
  const clearAll = useClearNotifications();
  const [clearConfirm, setClearConfirm] = useState<'items' | 'activity' | null>(null);
  // 🔔 전체 읽음 = the reservation list's read-all (no branchIds: own scope); it clears 예약 알림 unread and list dots alike.
  const markAllRead = useMarkAllReservationsRead();
  const [readAllConfirm, setReadAllConfirm] = useState(false);
  const dismissFailed = dismiss.isError || clearAll.isError;
  // Rows playing their exit (id → domino index). The API call starts once they are gone; when it settles the refetched
  // list no longer has them, or (on failure) they come back.
  const [leaving, setLeaving] = useState<Record<string, number>>({});
  function leaveThen(ids: string[], call: (restore: () => void) => void) {
    setLeaving((l) => ({ ...l, ...Object.fromEntries(ids.map((id, i) => [id, i])) }));
    const restore = () =>
      setLeaving((l) => Object.fromEntries(Object.entries(l).filter(([id]) => !ids.includes(id))));
    setTimeout(() => call(restore), leaveMs(ids.length));
  }
  const feedIds = (feed: 'items' | 'activity') =>
    (feed === 'items' ? itemsQuery.data : activityQuery.data?.items)?.map((i) => i.id) ?? [];
  // A row's wrapper: `motion-row` collapses it on leave; --i is its place in the domino exit. Rows have no entry
  // motion: the panel opens with its list already filled (owner, 2026-12-19).
  const rowProps = (id: string) => ({
    className: `motion-row ${id in leaving ? 'is-leaving' : ''}`,
    style: { '--i': leaving[id] ?? 0 } as CSSProperties,
  });

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      // Clicks in a dialog (e.g. 전체 비우기 confirm) keep the panel open so its rows can animate out behind it.
      const inDialog = (e.target as Element).closest?.('[aria-modal="true"]');
      if (menuRef.current && !menuRef.current.contains(e.target as Node) && !inDialog) {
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
  const [testModeOpen, setTestModeOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const install = useInstallApp();
  async function handleLogout() {
    await logout.mutateAsync();
    broadcastLogout();
    navigate('/login', { replace: true });
  }

  // One nav tree for both layouts: the md+ rail, and the drawer below md.
  const navClass = ({ isActive, section = false }: { isActive: boolean; section?: boolean }) =>
    `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-4 whitespace-nowrap max-md:min-h-11 max-md:rounded-xl max-md:px-3 max-md:text-[17px] max-md:leading-[22px] ${
      rail ? 'md:justify-center md:px-0' : ''
    } ${
      isActive
        ? 'bg-(--select-bg) font-semibold text-(--select-fg)'
        : section
          ? 'font-bold text-black hover:bg-(--fill-4)'
          : 'font-medium text-stone-800 hover:bg-(--fill-4)'
    }`;
  const label = (text: string) => <span className={rail ? 'md:sr-only' : ''}>{text}</span>;
  // Toolbar buttons: borderless glyphs on the glass bar (44pt targets on phones, macOS-sized from md).
  // Toolbar items inside one glass capsule (HIG Toolbars: group related items). 44pt on phones, 36 × 32 on macOS.
  const iconBtn =
    'relative inline-flex h-11 w-11 items-center justify-center rounded-full text-stone-800 hover:bg-(--fill-4) md:h-8 md:w-9';

  const bellBadge = bellCount;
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
    setAppBadge(alertTotal);
  }, [alertTotal, alertLabel]);
  useEffect(
    () => () => {
      document.title = document.title.replace(TITLE_COUNT, '');
      setAppBadge(0);
    },
    [],
  );
  const push = usePush();

  const panelHeader = (title: string, feed: 'items' | 'activity', hasItems: boolean, note?: ReactNode, extra?: ReactNode) => (
    <div className="mb-2 border-b border-(--separator-soft) px-1 pb-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold text-black">{title}</span>
        <span className="flex items-center gap-2 text-xs text-stone-500">
          {note}
          {extra}
          {hasItems && (
            <button
              type="button"
              data-testid={`${feed}-clear-btn`}
              onClick={() => setClearConfirm(feed)}
              className="relative after:absolute after:-inset-x-1 after:-inset-y-3 font-semibold text-stone-600 underline-offset-2 hover:text-stone-900 hover:underline"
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
      onClick={() => leaveThen([id], (restore) => dismiss.mutate({ feed, id }, { onSettled: restore }))}
      className="absolute top-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-700"
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );

  const navGroup = (g: (typeof groups)[number]) => {
    const open = !!openGroups[g.id];
    const Icon = g.icon;
    return (
      <>
        <button
          type="button"
          onClick={() => onGroupClick(g.id)}
          // Sand only on the visible selected item: the child when the submenu shows, else the parent
          // (rail or closed submenu). With the child visible the parent just reads bold and dark.
          className={navClass({ isActive: inGroup(g.base) && (rail || !open), section: inGroup(g.base) && !rail && open })}
          data-testid={g.testId}
          title={g.label}
          aria-expanded={open}
          aria-controls={`gnb-${g.id}-menu`}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {label(g.label)}
          <ChevronDown
            className={`ml-auto h-4 w-4 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''} ${rail ? 'md:hidden' : ''}`}
            aria-hidden="true"
          />
        </button>
        {/* Always mounted so it can fold open/closed (grid row 0fr ↔ 1fr); closed it is invisible and inert. */}
        <div
          inert={!open}
          className={`grid transition-[grid-template-rows,visibility] duration-(--motion-base) ease-(--ease-out) ${
            open ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'
          } ${rail ? 'md:hidden' : ''}`}
        >
          {/* Active items (both levels) use the sand selection tokens; the theme colour is for action buttons only. */}
          <ul id={`gnb-${g.id}-menu`} className="min-h-0 space-y-0.5 overflow-hidden">
            {g.items.map((t) => (
              <li key={t.to}>
                <NavLink
                  to={t.to}
                  data-testid={t.testId}
                  className={({ isActive }) =>
                    `block rounded-lg py-1.5 pr-2 pl-9 text-[13px] leading-4 whitespace-nowrap max-md:rounded-xl max-md:py-3 max-md:pl-11 max-md:text-[15px] max-md:leading-5 ${
                      isActive ? 'bg-(--select-bg) font-semibold text-(--select-fg)' : 'font-medium text-stone-600 hover:bg-(--fill-4) hover:text-black'
                    }`
                  }
                >
                  {t.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  };

  return (
    <div className="min-h-screen overflow-x-clip">
      {/* Top bar (desktop and mobile, Cloudflare-style): brand left; alerts and My right. Liquid Glass via .glass-bar
          (material on ::before, so the bar never becomes the containing block of its fixed popups). */}
      <header
        data-testid="topbar"
        className={`glass-bar sticky top-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 pt-[env(safe-area-inset-top)] pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] md:h-[60px] md:pr-6 md:pl-6 ${
          collapsed ? 'md:ml-[calc(4rem+10px)]' : 'md:ml-[calc(15rem+10px)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          data-testid="gnb-drawer-btn"
          aria-label="메뉴 열기"
          aria-expanded={drawerOpen}
          aria-controls="gnb-drawer"
          className="glass-capsule inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone-800 md:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Link to="/" data-testid="gnb-home-logo" aria-label="홈으로" className="shrink-0">
            <img src="/brand/wangbijib-logo.png" alt="" className="h-7 w-auto max-w-full object-contain" />
          </Link>
          <div className="hidden leading-tight min-[400px]:block">
            <Link to="/" data-testid="gnb-home-title" className="block text-sm font-bold text-stone-900 hover:text-stone-700 sm:text-base">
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
                    // motion-fade replays each time display turns block.
                    versionPinned ? 'motion-fade block' : 'motion-fade hidden group-focus-within:block group-hover:block'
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

        <div className="glass-group flex items-center gap-0.5 rounded-full p-0.5 md:p-1" ref={menuRef}>
            {/* Screens update by push (SSE); only a broken connection is surfaced. */}
            {sseStatus !== 'connected' && (
              <span
                role="status"
                title={SSE_LABEL[sseStatus].text}
                aria-label={SSE_LABEL[sseStatus].text}
                data-testid="sse-status-dot"
                data-status={sseStatus}
                className={`mx-2 h-2.5 w-2.5 shrink-0 rounded-full ${SSE_LABEL[sseStatus].dot}`}
              />
            )}
            {/* Activity feed button */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => toggleMenu('activity', e.currentTarget)}
                aria-label="예약 알림 피드"
                aria-expanded={openMenu === 'activity'}
                data-testid="activity-feed-btn"
                className={iconBtn}
              >
                <Bell className="h-4 w-4" />
                {activityUnread > 0 && (
                  <span
                    key={activityBadge}
                    data-testid="activity-badge"
                    className="motion-badge absolute -top-0.5 -right-0.5 inline-flex h-[18px] min-w-[18px] ring-2 ring-white/80 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white"
                  >
                    {activityBadge}
                  </span>
                )}
              </button>

              {openMenu === 'activity' && (
                <div
                  data-testid="activity-panel"
                  ref={menuMotion}
                  style={menuStyle}
                  className="motion-menu glass-popover fixed z-50 flex flex-col rounded-[22px] p-3"
                >
                  {panelHeader(
                    '예약 알림',
                    'activity',
                    !!activityQuery.data?.items.length,
                    '최근 20건',
                    <button
                      type="button"
                      data-testid="activity-read-all-btn"
                      disabled={activityUnread === 0}
                      onClick={() => setReadAllConfirm(true)}
                      className="relative after:absolute after:-inset-x-1 after:-inset-y-3 font-semibold text-stone-600 underline-offset-2 hover:text-stone-900 hover:underline disabled:cursor-not-allowed disabled:text-stone-300 disabled:no-underline"
                    >
                      전체 읽음
                    </button>,
                  )}
                  {/* min-h-16 = the empty-state line's height (py-6 + 16px text), so a cleared list never shrinks below it. */}
                  <div className="min-h-16 overflow-y-auto overscroll-contain text-xs sm:max-h-72">
                    {!activityQuery.data?.items.length ? (
                      <p className="motion-fade py-6 text-center text-stone-400">최근 예약 변동이 없습니다.</p>
                    ) : (
                      activityQuery.data.items.map((item) => (
                        <div key={item.id} {...rowProps(item.id)}>
                        <div className="relative" data-testid="activity-item" data-read={item.isRead}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            navigate(reservationLink(item.reservationId));
                          }}
                          className={`mb-1.5 block w-full rounded-xl border border-black/[0.06] bg-white/50 py-2 pr-8 pl-2.5 text-left hover:bg-white/80 ${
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
                              {[ACTOR_LABEL[item.actorType] ?? item.actorType, item.branchNameKo && shortBranchName(item.branchNameKo)].filter(Boolean).join(' · ')}
                            </span>
                            <time dateTime={item.occurredAt} data-testid="activity-time" className="shrink-0 tabular-nums">
                              {formatKstFeedTime(item.occurredAt)}
                            </time>
                          </div>
                        </button>
                        {dismissBtn('activity', item.id, item.summary)}
                        </div>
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
                aria-expanded={openMenu === 'bell'}
                data-testid="notification-bell-btn"
                className={iconBtn}
              >
                <TriangleAlert className="h-4 w-4" />
                {bellBadge > 0 && (
                  <span
                    key={bellBadge}
                    className="motion-badge absolute -top-0.5 -right-0.5 inline-flex h-[18px] min-w-[18px] ring-2 ring-white/80 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {bellBadge > 99 ? '99+' : bellBadge}
                  </span>
                )}
              </button>

              {openMenu === 'bell' && (
                <div
                  data-testid="notification-panel"
                  ref={menuMotion}
                  style={menuStyle}
                  className="motion-menu glass-popover fixed z-50 flex flex-col rounded-[22px] p-3"
                >
                  {panelHeader('시스템 알림', 'items', !!itemsQuery.data?.length, bellBadge > 0 ? `${bellBadge}건` : undefined)}
                  <div className="min-h-16 overflow-y-auto overscroll-contain text-xs sm:max-h-72">
                    {itemsQuery.isLoading ? (
                      <Spinner className="py-6" />
                    ) : !itemsQuery.data?.length ? (
                      <p className="motion-fade py-6 text-center text-stone-400">확인할 시스템 알림이 없습니다.</p>
                    ) : (
                      itemsQuery.data.map((item) => {
                        const badge = ISSUE_BADGE[item.category] ?? { text: '알림', cls: 'border-stone-200 bg-stone-50 text-stone-700' };
                        const [title, detail] = issueLines(item.category, item.summary);
                        const sub = [detail, item.branchNameKo && shortBranchName(item.branchNameKo)].filter(Boolean).join(' · ');
                        return (
                          <div key={item.id} {...rowProps(item.id)}>
                          <div className="relative">
                          <button
                            type="button"
                            title={item.summary}
                            data-testid="issue-item"
                            onClick={() => {
                              setOpenMenu(null);
                              navigate(
                                item.category === 'pendingApprovalUsers'
                                  ? '/settings/users?status=PENDING'
                                  : reservationLink(item.reservationId),
                              );
                            }}
                            className="mb-1 flex w-full items-center gap-2.5 rounded-[14px] bg-white/60 py-2 pr-8 pl-2.5 text-left hover:bg-white/90"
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
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>


            {/* My: 내 정보 · 계정 설정 · 로그아웃 */}
            <div className="relative">
              <button
                type="button"
                ref={myBtnRef}
                onClick={(e) => toggleMenu('my', e.currentTarget)}
                aria-label="내 계정"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'my'}
                aria-controls="my-menu"
                data-testid="my-menu-btn"
                className={iconBtn}
              >
                <CircleUser className="h-5 w-5" aria-hidden="true" />
              </button>
              {openMenu === 'my' && (
                <div
                  id="my-menu"
                  role="menu"
                  aria-label="내 계정"
                  data-testid="my-menu"
                  ref={menuMotion}
                  style={menuStyle}
                  onKeyDown={onMyMenuKey}
                  className="motion-menu glass-popover fixed z-50 overflow-y-auto rounded-[14px] py-1.5"
                >
                  <div className="mx-1.5 mb-1 border-b border-(--separator-soft) px-2.5 pt-1.5 pb-2.5" data-testid="my-info">
                    <div className="text-[11px] font-semibold text-stone-400">내 정보</div>
                    <div className="mt-1 truncate text-sm font-bold text-stone-900" data-testid="admin-user-name">
                      {me.name}
                    </div>
                    <div className="truncate text-xs text-stone-500">{me.email}</div>
                    <div className="mt-1 text-xs text-stone-500">
                      {roleLabel(me.role, me.isSuperAdmin)} · {me.branchIds.length}개 지점
                    </div>
                  </div>
                  <div className="pt-1">
                    <Link
                      to="/account"
                      role="menuitem"
                      data-testid="nav-account"
                      onClick={() => setOpenMenu(null)}
                      className="mx-1.5 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-black hover:bg-(--fill-4) focus:bg-(--fill-4) focus:outline-none max-sm:min-h-11 max-sm:text-[15px]"
                    >
                      <UserRound className="h-4 w-4" aria-hidden="true" />
                      계정 설정
                    </Link>
                    {!install.hidden && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="install-app-btn"
                        onClick={() => {
                          setOpenMenu(null);
                          if (install.canPrompt) void install.prompt();
                          else setInstallOpen(true);
                        }}
                        className="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-black hover:bg-(--fill-4) focus:bg-(--fill-4) focus:outline-none max-sm:min-h-11 max-sm:text-[15px]"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        앱 설치
                      </button>
                    )}
                    {push.available && (
                      // A settings switch, not an action label: the row always reads 푸시 알림 and the switch shows this
                      // device's current state (HIG Toggles, same look as `.switch`) — 켜기/끄기 labels read as the opposite of the state.
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={push.on}
                        data-testid="push-toggle-btn"
                        disabled={push.busy}
                        onClick={() => void push.toggle()}
                        className="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-black hover:bg-(--fill-4) focus:bg-(--fill-4) focus:outline-none disabled:opacity-60 max-sm:min-h-11 max-sm:text-[15px]"
                      >
                        {push.on ? <BellRing className="h-4 w-4" aria-hidden="true" /> : <BellOff className="h-4 w-4 text-stone-400" aria-hidden="true" />}
                        <span className="flex-1">
                          푸시 알림
                          <span className="block text-[11px] font-normal text-stone-500" data-testid="push-state">
                            {push.busy ? '바꾸는 중…' : push.on ? '이 기기에서 받는 중' : '꺼짐'}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-(--motion-fast) ${push.on ? 'bg-(--switch-on)' : 'bg-stone-300'}`}
                        >
                          <span
                            className={`absolute top-[2px] left-[2px] h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform duration-(--motion-fast) ease-(--ease-out) ${push.on ? 'translate-x-4' : ''}`}
                          />
                        </span>
                      </button>
                    )}
                    {me.realRole === 'ADMIN' && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="test-mode-btn"
                        onClick={() => {
                          setOpenMenu(null);
                          setTestModeOpen(true);
                        }}
                        className="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-black hover:bg-(--fill-4) focus:bg-(--fill-4) focus:outline-none max-sm:min-h-11 max-sm:text-[15px]"
                      >
                        <FlaskConical className="h-4 w-4" aria-hidden="true" />
                        테스트 모드
                      </button>
                    )}
                    {push.error && (
                      <p role="alert" data-testid="push-error" className="px-4 pb-1 text-xs text-rose-700">
                        {push.error}
                      </p>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="logout-btn"
                      disabled={logout.isPending}
                      onClick={() => {
                        setOpenMenu(null);
                        setLogoutConfirm(true);
                      }}
                      className="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-rose-700 hover:bg-(--fill-4) focus:bg-(--fill-4) focus:outline-none max-sm:min-h-11 max-sm:text-[15px]"
                    >
                      <Power className="h-4 w-4" aria-hidden="true" />
                      로그아웃
                    </button>
                  </div>
                </div>
              )}
            </div>
        </div>
      </header>

      {drawerOpen && (
        <div
          data-testid="gnb-drawer-backdrop"
          ref={exitMotion}
          className="motion-backdrop fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setDrawerOpen(false)} />
      )}
      {/* Left GNB: a drawer below md (hidden until opened); at md+ a rail under the top bar — pinned open (240px) or
          collapsed (64px), and a collapsed rail opens over the content while hovered or focused. */}
      <aside
        id="gnb-drawer"
        ref={drawerRef}
        data-testid="gnb"
        data-open={drawerOpen}
        data-collapsed={collapsed}
        data-expanded={!rail}
        role={drawerOpen ? 'dialog' : undefined}
        aria-modal={drawerOpen || undefined}
        aria-label={drawerOpen ? '메뉴' : undefined}
        tabIndex={-1}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true, 0)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHover(false, 0)}
        className={`glass-panel fixed inset-y-0 left-0 z-50 flex w-[80vw] max-w-xs flex-col gap-3 overflow-y-auto rounded-r-[28px] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] duration-(--motion-base) ease-(--ease-out) max-md:bg-(--glass-fill-thick) md:visible md:top-2.5 md:bottom-2.5 md:left-2.5 md:z-[45] md:max-w-none md:translate-x-0 md:rounded-[22px] md:px-2.5 md:pt-4 md:pb-3 md:transition-[width] ${
          // Visible at once on open (so focus can move in), hidden only after the slide-out.
          drawerOpen ? 'visible translate-x-0 transition-transform' : 'invisible -translate-x-full transition-[translate,visibility]'
        } ${rail ? 'md:w-16 md:px-2' : 'md:w-60'}`}
      >
        <div className="flex items-center justify-between gap-2 px-1 pb-1 md:hidden">
          <img src="/brand/wangbijib-logo.png" alt="왕비집 RMS" className="h-7 w-auto" />
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            data-testid="gnb-drawer-close"
            aria-label="메뉴 닫기"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-(--fill-3) text-stone-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <nav
          className="flex flex-1 flex-col items-stretch gap-1"
          aria-label="주 메뉴"
          // Choosing a menu item closes the drawer.
          onClick={(e) => (e.target as Element).closest('a') && setDrawerOpen(false)}
        >
          <NavLink to="/reservations" className={navClass} data-testid="nav-reservations" title="예약 목록">
            <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label('예약 목록')}
          </NavLink>
          <NavLink to="/calendar" className={navClass} data-testid="nav-calendar" title="캘린더">
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label('캘린더')}
          </NavLink>
          {showStats && (
            <NavLink to="/stats/reservations" className={navClass} data-testid="nav-analytics" title="통계">
              <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label('통계')}
            </NavLink>
          )}
          {showStats && (
            <NavLink to="/settlements" className={navClass} data-testid="nav-settlements" title="정산">
              <BanknotesIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label('정산')}
            </NavLink>
          )}
          {me.role === 'ADMIN' && (
            <NavLink to="/activity-logs" className={navClass} data-testid="nav-logs" title="로그">
              <History className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label('로그')}
            </NavLink>
          )}
          {groups[0].items.length > 0 && navGroup(groups[0])}
        </nav>

        {/* Left-aligned at the same x in every state (rail px-2 + pl-1 = expanded px-3), so the cursor never moves between clicks. */}
        <div className={`hidden pt-1 md:flex md:justify-start`}>
          <button
            type="button"
            onClick={toggleCollapsed}
            data-testid="gnb-collapse-btn"
            aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
            aria-expanded={!collapsed}
            title={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
            className="inline-flex h-8 w-9 items-center justify-center rounded-full text-stone-500 hover:bg-(--fill-4) hover:text-black"
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {/* Phones: iOS-style floating glass tab bar for the top-level sections. The menu drawer above still lists every
          item (submenus included), so nothing is lost; 통계·시스템 설정 open their first sub-page. */}
      <nav
        aria-label="탭 메뉴"
        data-testid="tab-bar"
        className="glass-capsule fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex w-[min(calc(100vw-2.5rem),30rem)] -translate-x-1/2 gap-0.5 rounded-full p-1 md:hidden"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = inGroup(t.base);
          return (
            <Link
              key={t.base}
              to={t.to}
              data-testid={t.testId}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[54px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] leading-3 font-semibold whitespace-nowrap ${
                active ? 'bg-black/[0.07] text-(--select-fg)' : 'text-stone-800 active:bg-(--fill-4)'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{t.label}</span>
            </Link>
          );
        })}
      </nav>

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
              onClick={() => {
                const feed = clearConfirm;
                setClearConfirm(null);
                leaveThen(feedIds(feed), (restore) => clearAll.mutate(feed, { onSettled: restore }));
              }}
              className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
            >
              {clearAll.isPending ? '비우는 중...' : '비우기'}
            </button>
          </div>
        </ModalFrame>
      )}

      {readAllConfirm && (
        <ModalFrame title="전체 읽음" onClose={() => setReadAllConfirm(false)} busy={markAllRead.isPending} testId="activity-read-all-dialog">
          <p className="text-stone-700">
            볼 수 있는 모든 지점의 예약 알림과 읽지 않은 예약을 모두 읽음 처리하시겠습니까? 내 계정에서만 읽음으로 바뀌며, 예약 목록의 안 읽음 표시도 함께 사라집니다.
          </p>
          {markAllRead.isError && (
            <p role="alert" className="text-xs text-rose-700">
              읽음 처리하지 못했습니다. 다시 시도하세요.
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={markAllRead.isPending}
              onClick={() => setReadAllConfirm(false)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={markAllRead.isPending}
              data-testid="activity-read-all-confirm-btn"
              onClick={() => markAllRead.mutate(undefined, { onSuccess: () => setReadAllConfirm(false) })}
              className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
            >
              {markAllRead.isPending ? '처리 중...' : '전체 읽음'}
            </button>
          </div>
        </ModalFrame>
      )}

      {testModeOpen && <TestModeDialog me={me} onClose={() => setTestModeOpen(false)} />}
      {installOpen && <InstallAppDialog platform={install.platform} onClose={() => setInstallOpen(false)} />}

      <div className={collapsed ? 'md:pl-[calc(4rem+10px)]' : 'md:pl-[calc(15rem+10px)]'}>
      <TestModeBanner me={me} />
      {hqChannelMissing && (
        <div role="alert" data-testid="telegram-missing-banner" className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-amber-900">
            <span>텔레그램 채널 미설정 — 통합 예약알림 채널이 비어 있어 통합 예약알림 텔레그램이 발송되지 않습니다</span>
            <Link to="/settings/telegram" className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold">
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

      {/* Phones: room for the floating tab bar and the home indicator below the last row. */}
      <main
        ref={mainRef}
        className={`mx-auto pt-2 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] md:px-6 md:pt-1 md:pb-8 ${wide ? 'max-w-[1920px]' : 'max-w-7xl'}`}
      >
        {children}
      </main>
      </div>
    </div>
  );
}
