// Same rule as the API (reservation-api.md 1.2): trim + collapse spaces, 2-50 chars, English letters/space . - ', first char a letter.
const GUEST_NAME_RE = /^[A-Za-z][A-Za-z .'-]*$/;

export const normalizeGuestName = (name: string) => name.trim().replace(/\s+/g, ' ');

export function guestNameError(name: string): string | null {
  const n = normalizeGuestName(name);
  return n.length >= 2 && n.length <= 50 && GUEST_NAME_RE.test(n)
    ? null
    : "고객명은 영문 2~50자(영문·공백·. - ' 허용, 첫 글자 영문)로 입력하세요.";
}
