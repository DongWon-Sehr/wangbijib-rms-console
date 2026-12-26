import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, formatApiError } from '../../api/client';
import { useBookingPolicy } from '../../api/queries';
import { depositStartPax } from '../reservations/deposit';
import { toKstDateTime } from '../../utils/kst';
import { apiJson } from './api';

type Provider = { code: 'paypal' | 'stripe'; configured: boolean; enabled: boolean; checkedAt: string | null };
const NAMES: Record<Provider['code'], string> = { paypal: 'PayPal', stripe: 'Stripe' };
const KEY = ['admin', 'ops', 'payment-providers'];

/** The one provider guests pay a deposit with. Keys live in the server env; switching to one runs a live check and switches the other off. */
export function PaymentProvidersTab({ onResult }: { onResult: (msg: string | null, err: string | null) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => apiJson<Provider[]>('/admin/payment-providers') });
  const [busy, setBusy] = useState<string | null>(null);
  const depositFrom = depositStartPax(useBookingPolicy().data);

  async function switchTo(p: Provider) {
    setBusy(p.code);
    onResult(null, null);
    try {
      await apiJson(`/admin/payment-providers/${p.code}`, { method: 'PATCH', body: JSON.stringify({ enabled: true }) });
      await qc.invalidateQueries({ queryKey: KEY });
      onResult(`${NAMES[p.code]} 연동 확인을 통과해 결제사를 ${NAMES[p.code]}로 바꿨습니다.`, null);
    } catch (e) {
      // The provider's own reason (wrong key, ...) follows our message.
      const reason = e instanceof ApiError && e.code === 'PROVIDER_CHECK_FAILED' ? ` (${e.message})` : '';
      onResult(null, formatApiError(e) + reason);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-(--separator) bg-white p-4 text-xs" data-testid="payment-providers">
      <p className="text-stone-600">
        예약금 대상{depositFrom != null && `(${depositFrom}인 이상)`} 예약의 카드 예약금을 받을 결제사를 한 곳 고릅니다. 한 번에 한 곳만 쓸 수 있고, 다른 곳으로 바꾸면 쓰던 곳은 자동으로
        꺼집니다. API 키는 서버 환경변수로 관리하며, 바꿀 때 키가 실제로 동작하는지 확인합니다. 이미 받은 예약금은 설정과 관계없이 결제한
        결제사에서 처리됩니다.
      </p>
      {(q.data ?? []).map((p) => (
        <div key={p.code} data-testid={`payment-provider-${p.code}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 p-3">
          <span className="flex w-24 items-center">
            {/* Official logos, unmodified: PayPal's from paypalobjects.com, Stripe's wordmark from its logo kit. */}
            <img src={`/brand/${p.code}.svg`} alt={NAMES[p.code]} className={p.code === 'stripe' ? 'h-9 w-auto' : 'h-6 w-auto'} />
          </span>
          <span
            data-testid={`payment-provider-state-${p.code}`}
            className={`rounded-full px-2 py-0.5 font-semibold ${p.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}
          >
            {p.enabled ? '사용 중' : '꺼짐'}
          </span>
          <span className="min-w-48 flex-1 text-stone-500">
            {!p.configured
              ? '서버에 API 키가 없습니다. 키를 설정하고 서버를 다시 시작한 뒤 켤 수 있습니다.'
              : p.checkedAt
                ? `마지막 연동 확인: ${toKstDateTime(p.checkedAt)}`
                : '연동 확인 전'}
          </span>
          <button
            type="button"
            data-testid={`payment-provider-toggle-${p.code}`}
            disabled={busy !== null || p.enabled || !p.configured}
            title={p.enabled ? '끄려면 다른 결제사로 바꾸세요. 결제사는 항상 한 곳이 켜져 있어야 합니다.' : undefined}
            onClick={() => void switchTo(p)}
            className={`min-w-28 rounded-lg px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
              p.enabled ? 'border border-stone-300 text-stone-700' : 'bg-[#8B2635] text-white'
            }`}
          >
            {busy === p.code ? '확인 중…' : p.enabled ? '사용 중' : '이 결제사로 바꾸기'}
          </button>
        </div>
      ))}
    </div>
  );
}
