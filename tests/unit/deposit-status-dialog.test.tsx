import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminReservationDetail } from '../../src/api/queries';
import { DepositStatusDialog } from '../../src/features/reservations/DepositStatusDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base = {
  id: 'r1',
  reservationCode: 'WBJ-DEP001',
  guestName: 'Jane Doe',
  reservedDate: '2026-12-24',
  slotTime: '18:00',
  totalAuthorizedAmountUsd: 200,
} as unknown as AdminReservationDetail;

let el: HTMLDivElement;
let root: Root;
const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

function type(id: string, value: string) {
  const input = q(id) as HTMLTextAreaElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const click = (id: string) => act(() => q(id)!.click());

function render(kind: 'NO_SHOW' | 'CANCELLED', today: string, onConfirm = vi.fn()) {
  vi.setSystemTime(new Date(`${today}T03:00:00.000Z`));
  act(() =>
    root.render(<DepositStatusDialog d={base} kind={kind} error={null} busy={false} onClose={() => {}} onConfirm={onConfirm} />),
  );
  return onConfirm;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.useRealTimers();
});

describe('DepositStatusDialog', () => {
  it.each([
    ['2026-12-20', 'VOID', '$0.00'],
    ['2026-12-22', 'CAPTURE_50', '$100.00'],
    ['2026-12-23', 'CAPTURE_100', '$200.00'],
    ['2026-12-24', 'CAPTURE_100', '$200.00'],
  ])('CANCELLED on %s defaults to %s', (today, action) => {
    render('CANCELLED', today);
    expect((q(`deposit-action-${action}`) as HTMLInputElement).checked).toBe(true);
    expect(q('deposit-exception-warning')).toBeNull();
    expect(el.textContent).toContain('승인 $100.00');
  });

  it('warns on an exception choice, requires a 5+ char reason and confirms twice', () => {
    const onConfirm = render('CANCELLED', '2026-12-23');
    click('deposit-action-VOID');
    expect(q('deposit-exception-warning')!.textContent).toContain('정책 기본값과 다른 예외 처리');
    expect((q('deposit-status-next') as HTMLButtonElement).disabled).toBe(true);
    type('deposit-status-reason', '짧음');
    expect((q('deposit-status-next') as HTMLButtonElement).disabled).toBe(true);
    expect(q('deposit-status-hint')!.textContent).toContain('사유 2/5자 이상');
    type('deposit-status-reason', '고객 항공편 결항 확인');
    click('deposit-status-next');
    expect(q('deposit-status-summary')!.textContent).toContain('가승인 $200.00을 청구 없이 취소');
    expect(onConfirm).not.toHaveBeenCalled();
    click('deposit-status-confirm');
    expect(onConfirm).toHaveBeenCalledWith('VOID', '고객 항공편 결항 확인');
  });

  it('NO_SHOW is always CAPTURE_100 and needs the 10-minute grace checkbox', () => {
    const onConfirm = render('NO_SHOW', '2026-12-24');
    expect(q('deposit-action-VOID')).toBeNull();
    expect(q('noshow-capture-amount')!.textContent).toContain('$200.00 100%');
    type('deposit-status-reason', '30분 경과 연락 두절');
    expect((q('deposit-status-next') as HTMLButtonElement).disabled).toBe(true);
    expect(q('deposit-status-hint')!.textContent).toContain('✓ 사유');
    expect(q('deposit-status-hint')!.textContent).toContain('• 지각 유예·연락 두절 확인 체크');
    click('noshow-grace-checkbox');
    click('deposit-status-next');
    expect(q('deposit-status-summary')!.textContent).toContain('보증금 $200.00을 승인');
    click('deposit-status-confirm');
    expect(onConfirm).toHaveBeenCalledWith('CAPTURE_100', '30분 경과 연락 두절');
  });
});
