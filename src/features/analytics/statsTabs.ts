/** 통계 sub-pages, `/stats/<id>`; shown as the 통계 submenu in the GNB (console-spec 3.2). Every role sees both. */
export const STATS_TABS = [
  { id: 'reservations', label: '예약현황 통계' },
  { id: 'overseas-cards', label: '해외 카드 결제' },
] as const;
