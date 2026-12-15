// Copied from wangbijib-rms-booking `src/utils/emailTypo.ts` (same domain list and typo suggestion as the booking site).
// Global & overseas major domains for the email domain dropdown (foreign guests only).
export const EMAIL_DROPDOWN_DOMAINS = [
  'gmail.com',
  'icloud.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'me.com',
  'yahoo.co.jp',
  'yahoo.com.tw',
  'qq.com',
  '163.com',
  'protonmail.com',
] as const;

// booking-spec.md 3 Step 3: 15 global & Asian major domains for typo suggestion.
export const COMMON_EMAIL_DOMAINS = [
  ...EMAIL_DROPDOWN_DOMAINS,
  'naver.com',
  'daum.net',
  'hanmail.net',
] as const;

const COMMON_DOMAINS = COMMON_EMAIL_DOMAINS;

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2]![j - 2]! + cost);
      }
      dp[i]![j] = best;
    }
  }
  return dp[m]![n]!;
}

export function suggestEmailCorrection(email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return null;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  if (!domain.includes('.') || (COMMON_DOMAINS as readonly string[]).includes(domain)) return null;

  let bestDomain: string | null = null;
  let bestDist = 3;
  for (const candidate of COMMON_DOMAINS) {
    const maxDist = candidate.length <= 6 ? 1 : 2;
    const dist = damerauLevenshtein(domain, candidate);
    if (dist > 0 && dist <= maxDist && dist < bestDist) {
      bestDist = dist;
      bestDomain = candidate;
    }
  }
  return bestDomain ? `${local}@${bestDomain}` : null;
}
