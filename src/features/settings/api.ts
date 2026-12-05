import { API_BASE_URL } from '../../config/env';

// Settings endpoints have untyped responses in openapi.json, so they use plain fetch.
export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as { data?: T; error?: { message?: string } };
  if (!res.ok) throw new Error(body.error?.message ?? '요청 처리에 실패했습니다.');
  return (body.data ?? body) as T;
}
