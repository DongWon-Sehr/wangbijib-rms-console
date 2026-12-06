import { ApiError } from './client';

/**
 * Keeps one Idempotency-Key per user action. Re-sending the same payload (timeout retry, double click)
 * reuses the key so the server returns the first result; success or IDEMPOTENCY_MISMATCH rotates it.
 */
export function createIdempotencyKeys(newKey: () => string = () => crypto.randomUUID()) {
  const store = new Map<string, { key: string; payload: string }>();

  function keyFor(action: string, payload: unknown): string {
    const json = JSON.stringify(payload ?? null);
    const hit = store.get(action);
    if (hit && hit.payload === json) return hit.key;
    const key = newKey();
    store.set(action, { key, payload: json });
    return key;
  }

  async function run<T>(action: string, payload: unknown, fn: (key: string) => Promise<T>): Promise<T> {
    const key = keyFor(action, payload);
    try {
      const result = await fn(key);
      store.delete(action);
      return result;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'IDEMPOTENCY_MISMATCH') store.delete(action);
      throw err;
    }
  }

  return { keyFor, run };
}
