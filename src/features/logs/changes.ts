// Mirrors the API's redaction list (security-rbac-and-privacy-policy.md); never render these.
const SENSITIVE_KEYS = new Set([
  'managetoken',
  'token_hash',
  'tokenhash',
  'raw_payload',
  'rawpayload',
  'turnstiletoken',
  'authorization',
  'cookie',
  'access_token',
  'accesstoken',
  'refresh_token',
  'refreshtoken',
  'state',
]);

export interface ChangeEntry {
  field: string;
  before: unknown;
  after: unknown;
}

/** `changesJson` (`{ field: { before, after } }`) → rows, sensitive keys dropped. */
export function changeEntries(changes: unknown): ChangeEntry[] {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return [];
  return Object.entries(changes as Record<string, unknown>)
    .filter(([field]) => !SENSITIVE_KEYS.has(field.toLowerCase()))
    .map(([field, v]) => {
      const pair = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
      return 'before' in pair || 'after' in pair
        ? { field, before: pair.before ?? null, after: pair.after ?? null }
        : { field, before: null, after: v };
    });
}

export function formatValue(v: unknown): string {
  if (v === null || v === undefined) return '-';
  return typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v);
}
