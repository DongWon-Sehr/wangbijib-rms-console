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
  MAX_PAX_EXCEEDED: '지점 최대 인원을 초과했습니다. 정원 초과 허용을 체크해 진행할 수 있습니다.',
  NO_SHOW_WINDOW_INVALID: '노쇼 처리는 방문 시각 10분 후부터 방문일+2일까지만 가능합니다.',
  NOT_FOUND: '요청한 대상을 찾을 수 없습니다.',
  CONFLICT: '현재 상태에서는 처리할 수 없는 요청입니다.',
  VALIDATION_ERROR: '입력값을 다시 확인해 주세요.',
  RATE_LIMITED: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  LAST_ADMIN_PROTECTED: '최소 1명의 활성 ADMIN 계정이 유지되어야 합니다.',
};

export function formatApiError(err: unknown): string {
  if (err instanceof ApiError) {
    return ERROR_MESSAGES_KO[err.code] ?? err.message;
  }
  if (
    err instanceof TypeError ||
    (err instanceof Error && /failed to fetch|networkerror|load failed/i.test(err.message))
  ) {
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
  throw new ApiError(
    res.response.status,
    errObj?.code ?? 'INTERNAL_ERROR',
    errObj?.message ?? `HTTP ${res.response.status}`,
    errObj?.details,
  );
}
