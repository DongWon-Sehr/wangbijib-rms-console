import type { AdminMe } from '../../api/queries';

export type SettingsTab = 'slots' | 'branches' | 'mail' | 'signature' | 'holidays' | 'telegram' | 'payments' | 'users' | 'migration';

/** 설정 sub-pages, `/settings/<id>`; shown as the 설정 submenu in the GNB (console-spec 3.2). */
const SETTINGS_TABS: Array<{ id: SettingsTab; label: string; adminOnly?: boolean; superAdminOnly?: boolean }> = [
  { id: 'slots', label: '슬롯 관리' },
  { id: 'branches', label: '지점 · 영업시간 관리' },
  { id: 'mail', label: '메일 템플릿 관리' },
  { id: 'signature', label: '서명 관리', adminOnly: true },
  { id: 'holidays', label: '공휴일 관리', adminOnly: true },
  { id: 'telegram', label: '텔레그램 채널 관리', adminOnly: true },
  { id: 'payments', label: '결제 연동 관리', adminOnly: true },
  { id: 'users', label: '사용자 관리', adminOnly: true },
  { id: 'migration', label: '마이그레이션', superAdminOnly: true },
];

/** VIEWER has no 설정 at all (only 예약 목록·캘린더, console-spec 2.2). */
export const visibleSettingsTabs = (me: AdminMe) =>
  me.role === 'VIEWER'
    ? []
    : SETTINGS_TABS.filter((t) => (!t.adminOnly || me.role === 'ADMIN') && (!t.superAdminOnly || me.isSuperAdmin));
