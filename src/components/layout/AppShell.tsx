import { CalendarDays, ClipboardList, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useLogout, type AdminMe } from '../../api/queries';

const ROLE_LABEL: Record<AdminMe['role'], string> = {
  ADMIN: '최고관리자',
  MANAGER: '지점관리자',
  VIEWER: '열람전용',
};

export function AppShell({ me, children }: { me: AdminMe; children: ReactNode }) {
  const navigate = useNavigate();
  const logout = useLogout();

  async function handleLogout() {
    await logout.mutateAsync();
    navigate('/login', { replace: true });
  }

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
      isActive
        ? 'bg-[#8B2635] text-white'
        : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
    }`;

  return (
    <div className="min-h-screen bg-[#F8F7F4]">
      <header className="sticky top-0 z-30 border-b border-[#E7E2DA] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B2635] text-sm font-bold text-white">
                W
              </span>
              <div className="leading-tight">
                <div className="text-sm font-bold text-stone-900 sm:text-base">왕비집 RMS</div>
                <div className="text-[11px] text-stone-500">관리자 콘솔</div>
              </div>
            </div>

            <nav className="flex items-center gap-1" aria-label="주 메뉴">
              <NavLink to="/reservations" className={navClass} data-testid="nav-reservations">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>예약 목록</span>
              </NavLink>
              <NavLink to="/calendar" className={navClass} data-testid="nav-calendar">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>캘린더</span>
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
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

      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
