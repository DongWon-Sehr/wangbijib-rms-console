/** First line the legacy import puts in private_notes. */
export const LEGACY_IMPORT_MARKER = '[이관] 레거시 예약';

// shortcut: 전환기 전용, 레거시 환불 완료 후 삭제
// Ported from the AS-IS admin (wangbijib-rms-admin javascript.html: REFUND_ORDER_URLS).

type PaymentLike = { provider?: unknown; status?: unknown };

/** Old-site deposit (provider is sent to ADMIN only, so MANAGER/VIEWER never match). */
export const legacyPayment = <P extends PaymentLike>(payments: P[]) => payments.find((p) => p.provider === 'legacy_squarespace');

/** Old-site deposit still held: staff must refund it in Squarespace. */
export const legacyCapturedPayment = <P extends PaymentLike>(payments: P[]) =>
  payments.find((p) => p.provider === 'legacy_squarespace' && p.status === 'CAPTURED');

/** Squarespace order admin for deposit refunds. Mobile can only launch the app (it ignores paths). */
const SQUARESPACE_ORDER_URLS = {
  desktop: 'https://piccolo-algae-tkjr.squarespace.com/config/commerce/orders',
  android:
    'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.squarespace.android.squarespaceapp;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.squarespace.android.squarespaceapp;end',
  ios: 'squarespace-app://',
};

/** href + target per device; iOS scheme navigation must have no target. iPadOS reports as Macintosh with touch. */
export function squarespaceOrderLink(userAgent: string, maxTouchPoints: number): { href: string; target?: '_blank' } {
  const ios = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
  if (ios) return { href: SQUARESPACE_ORDER_URLS.ios };
  return { href: /Android/i.test(userAgent) ? SQUARESPACE_ORDER_URLS.android : SQUARESPACE_ORDER_URLS.desktop, target: '_blank' };
}
