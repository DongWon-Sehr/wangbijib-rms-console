import { ApiError } from '../../api/client';
import { API_BASE_URL } from '../../config/env';

// Settings endpoints have untyped responses in openapi.json, so they use plain fetch.
export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as {
    data?: T;
    error?: { code?: string; message?: string; details?: Record<string, unknown> };
  };
  if (!res.ok) {
    // ApiError so formatApiError() can map codes (e.g. LAST_ADMIN_PROTECTED) to Korean messages.
    throw new ApiError(res.status, body.error?.code ?? 'INTERNAL_ERROR', body.error?.message ?? '요청 처리에 실패했습니다.', body.error?.details);
  }
  return (body.data ?? body) as T;
}
