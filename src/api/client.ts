import createClient from 'openapi-fetch';
import { API_BASE_URL } from '../config/env';
import type { paths } from './schema';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const ERROR_MESSAGES_KO: Record<string, string> = {
  UNAUTHORIZED: '로그인이 필요하거나 세션이 만료되었습니다.',
  FORBIDDEN: '이 작업을 수행할 권한이 없습니다.',
  FORBIDDEN_BRANCH: '접근 권한이 없는 지점입니다.',
  ACCOUNT_PENDING_APPROVAL: '관리자 승인 대기 중인 계정입니다.',
  ACCOUNT_REJECTED: '가입 신청이 거절된 계정입니다.',
  ACCOUNT_DISABLED: '비활성화된 계정입니다.',
  INVALID_OAUTH_STATE: '로그인 인증 상태가 만료되었습니다. 다시 시도해 주세요.',
  INVALID_REDIRECT_URI: '허용되지 않은 리다이렉트 주소입니다.',
  OAUTH_EXCHANGE_FAILED: '소셜 로그인 인증에 실패했습니다. 다시 시도해 주세요.',
  VERSION_CONFLICT: '다른 직원이 먼저 예약을 수정했습니다. 새로고침 후 다시 시도해 주세요.',
  SLOT_FULL: '선택한 시간대의 예약 정원이 마감되었습니다. 정원 초과 허용을 체크해 진행할 수 있습니다.',
  BRANCH_CLOSED: '선택한 날짜는 해당 지점 휴무일입니다.',
  ACTIVE_RESERVATION_EXISTS: '같은 이메일 또는 전화번호로 방문 예정인 예약(결제 대기 포함)이 이미 있습니다. 고객당 방문 예정 예약은 1건만 둘 수 있습니다.',
  MAX_PAX_EXCEEDED: '지점 최대 인원을 초과했습니다. 정원 초과 허용을 체크해 진행할 수 있습니다.',
  NO_SHOW_WINDOW_INVALID: '노쇼 처리는 방문 시각 10분 후부터 방문일+1일까지만 가능합니다.',
  NOT_FOUND: '요청한 대상을 찾을 수 없습니다.',
  CONFLICT: '현재 상태에서는 처리할 수 없는 요청입니다.',
  VALIDATION_ERROR: '입력값을 다시 확인해 주세요.',
  RATE_LIMITED: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  LAST_ADMIN_PROTECTED: '최소 1명의 활성 ADMIN 계정이 유지되어야 합니다.',
  PROVIDER_NOT_CONFIGURED: '서버에 이 결제사의 API 키가 설정되어 있지 않습니다.',
  PROVIDER_CHECK_FAILED: '연동 확인에 실패해 켜지 않았습니다. 서버의 API 키를 확인해 주세요.',
  LAST_PROVIDER: '결제사는 최소 1곳이 켜져 있어야 합니다.',
  REAUTHORIZATION_REQUIRED:
    '새 날짜가 예약금 승인 유효기간을 넘습니다. 원래 날짜로 두거나, 고객이 관리 링크에서 직접 날짜를 변경(카드 재승인)하도록 안내하세요.',
  IDEMPOTENCY_MISMATCH: '처리 중이거나 이미 다른 요청으로 처리되었습니다. 상태를 새로고침해 확인하세요.',
  IDEMPOTENCY_IN_PROGRESS: '처리 중이거나 이미 다른 요청으로 처리되었습니다. 상태를 새로고침해 확인하세요.',
  PAYMENT_PROVIDER_ERROR: '결제사 응답 오류입니다. 잠시 후 다시 시도해 주세요.',
  DEPOSIT_JOB_IN_PROGRESS: '이 예약금의 결제 처리가 아직 진행 중입니다. 완료된 뒤 상태를 새로고침하세요.',
  HOLIDAY_SYNC_FAILED: '공휴일 동기화에 실패했습니다. 다음 정기 실행에서 자동으로 재시도됩니다.',
  // shortcut: 전환기 전용, 레거시 환불 완료 후 삭제
  LEGACY_REFUND_NOT_ALLOWED: '환불이 필요한(승인) 상태의 이전 사이트 예약금이 아니어서 환불 완료로 처리할 수 없습니다. 최신 상태를 확인하세요.',
  LEGACY_REFUND_MANUAL: '이전 사이트(Squarespace) 예약금은 결제사로 환불할 수 없습니다. Squarespace에서 환불한 뒤 [환불 완료 처리]로 기록하세요.',
  DEPOSIT_REQUEST_TOO_LATE: '방문 2시간 전부터는 예약금 대상 예약(예약금 결제 필요)을 추가하거나 예약금이 더 필요한 인원으로 늘릴 수 없습니다.',
  LEGACY_PAID_NOT_ALLOWED: '예약금 결제 대기 중인 이관 확정 예약이 아니어서 Squarespace 결제로 기록할 수 없습니다. 최신 상태를 확인하세요.',
  LEGACY_PAID_CHECKOUT_ACTIVE: '고객이 새 사이트에서 결제를 진행 중이거나 카드가 등록되어 있습니다. 결제 진행 상태를 먼저 확인하세요.',
};

// `409 CONFLICT` carries the reason in details.reason (reservation-api.md 6.9 deposits, 8.3 users).
const CONFLICT_REASON_MESSAGES_KO: Record<string, string> = {
  ALREADY_PROCESSED: '이미 처리된 예약금입니다. 최신 상태를 확인하세요.',
  INVALID_DEPOSIT_STATE: '현재 예약금 상태에서는 처리할 수 없습니다. 최신 상태를 확인하세요.',
  INVALID_STATUS: '노쇼 확정된 예약만 노쇼 위약금을 승인할 수 있습니다. 최신 상태를 확인하세요.',
  EMAIL_ALREADY_REGISTERED: '이미 등록된 이메일입니다. 목록에서 해당 계정을 확인하세요.',
  INVALID_ACCOUNT_STATE: '현재 계정 상태에서는 처리할 수 없습니다. 목록을 새로고침해 최신 상태를 확인하세요.',
  SLUG_ALREADY_EXISTS: '이미 사용 중인 슬러그입니다. 다른 슬러그를 입력해 주세요.',
  // Settlement statements (reservation-api.md 8.5.2)
  SETTLEMENT_ALREADY_CONFIRMED: '이미 확정된 정산입니다. 새로고침 후 다시 확인해 주세요.',
  SETTLEMENT_UNMAPPED: '지점 미연결 결제가 있어 확정할 수 없습니다. 연결하거나 정산에서 제외한 후 다시 확정해 주세요.',
  SETTLEMENT_BLOCKED: '수수료 미확인 또는 환불 예정 내역이 있어 확정할 수 없습니다.',
  SETTLEMENT_CHANGED: '정산 금액이 변경되었습니다. 변경된 금액을 확인한 후 다시 확정해 주세요.',
  SETTLEMENT_STATUS: '정산 상태가 변경되었습니다. 새로고침 후 다시 확인해 주세요.',
  SETTLEMENT_PAYMENT_DELETED: '이 정산에 포함된 예약이 삭제되어 확정을 취소할 수 없습니다.',
  SETTLEMENT_ADJUSTED_LATER: '이후 정산에 이 정산의 조정 금액이 포함되어 있어 확정을 취소할 수 없습니다. 이후 정산의 확정을 먼저 취소해 주세요.',
  // DELETE /admin/reservations/:id (reservation-api.md 6.13)
  DEPOSIT_HELD: '예약금 가승인(또는 저장 카드)이 남아 있어 삭제할 수 없습니다. 먼저 [예약 취소] 또는 [예약금 환불]로 해제하세요.',
  DEPOSIT_CAPTURED: '받은 예약금이 남아 있어 삭제할 수 없습니다. 전액 [환불]하고 정산에서 해당 월을 확정한 뒤 삭제하세요(일부 환불 건은 매출 기록으로 남습니다).',
  LEGACY_REFUND_REQUIRED: '이전 사이트(Squarespace) 예약금이 환불되지 않아 삭제할 수 없습니다. 환불 후 [환불 완료 처리]를 먼저 하세요.',
  SETTLEMENT_PENDING: '확정되지 않은 정산 금액이 있어 삭제할 수 없습니다. 정산에서 해당 금액을 확정한 후 삭제해 주세요.',
  CHECKOUT_IN_PROGRESS: '고객이 예약금을 결제하는 중이라 삭제할 수 없습니다. 잠시 후 다시 시도하세요.',
};

/** Only 401/403 end the session; 429, 5xx and network errors keep it (the session check retries). */
export function isLoggedOutError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

/** True when no HTTP response arrived (offline, timeout, CORS) — the server may or may not have acted. */
export function isNetworkError(err: unknown): boolean {
  return (
    err instanceof TypeError ||
    (err instanceof Error && !(err instanceof ApiError) && /failed to fetch|networkerror|load failed|timeout/i.test(err.message))
  );
}

export function formatApiError(err: unknown): string {
  if (err instanceof ApiError) {
    const reason = err.code === 'CONFLICT' ? String(err.details?.reason ?? '') : '';
    if (err.code === 'RATE_LIMITED') {
      const sec = Number(err.details?.retryAfter ?? err.details?.retryAfterSec);
      return sec > 0 ? `요청이 너무 많습니다. ${sec}초 후 다시 시도해 주세요.` : ERROR_MESSAGES_KO.RATE_LIMITED!;
    }
    if (err.code === 'VALIDATION_ERROR' && err.details?.reason === 'BRANCH_LIST_MISMATCH') {
      return '그사이 지점 목록이 바뀌었습니다. [취소] 후 최신 목록에서 다시 정렬해 주세요.';
    }
    // PayPal safety guard: 409 on turning PayPal on, 400 on a booking-policy PATCH while PayPal is active.
    if (err.details?.reason === 'PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED') {
      return err.code === 'CONFLICT'
        ? 'PayPal 은 예약 가능 기간(전 지점 공통)이 21일 이하일 때만 켤 수 있습니다. 지점 목록 화면의 예약 정책에서 먼저 21일 이하로 낮춰 주세요.'
        : 'PayPal 사용 중에는 예약 가능 기간을 21일 넘게 설정할 수 없습니다.';
    }
    if (err.code === 'VALIDATION_ERROR' && Array.isArray(err.details?.unknownBranchIds)) {
      return '존재하지 않는 지점이 포함되어 있습니다. 새로고침 후 지점을 다시 선택해 주세요.';
    }
    return CONFLICT_REASON_MESSAGES_KO[reason] ?? ERROR_MESSAGES_KO[err.code] ?? err.message;
  }
  if (isNetworkError(err)) {
    return '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (err instanceof Error) return err.message;
  return '오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
}

export const apiClient = createClient<paths>({
  baseUrl: API_BASE_URL.replace(/\/api\/v1$/, ''),
  credentials: 'include',
});

export function unwrap<T>(res: { data?: T; error?: unknown; response: Response }): T {
  if (res.data !== undefined && res.response.ok) return res.data;
  const errObj = (res.error as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | undefined)?.error;
  // 429 carries Retry-After (rate limits); expose it as details.retryAfterSec for the query retry delay.
  const retryAfter = Number(res.response.headers.get('Retry-After'));
  throw new ApiError(
    res.response.status,
    errObj?.code ?? 'INTERNAL_ERROR',
    errObj?.message ?? `HTTP ${res.response.status}`,
    retryAfter > 0 ? { ...errObj?.details, retryAfterSec: retryAfter } : errObj?.details,
  );
}
