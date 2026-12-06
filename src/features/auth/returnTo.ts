// Remembers the in-app path an unauthenticated user tried to open, across the OAuth round trip
// (sessionStorage survives the provider redirect in the same tab).
const KEY = 'wbj.returnTo';
const DEFAULT_PATH = '/reservations';

function isSafePath(path: string | null): path is string {
  // Same-origin absolute paths only: blocks `//evil.com`, `/\evil.com` and full URLs.
  return !!path && path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\');
}

export function saveReturnTo(path: string) {
  if (!isSafePath(path) || path === '/' || path.startsWith('/login')) return;
  sessionStorage.setItem(KEY, path);
}

export function consumeReturnTo(): string {
  const path = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return isSafePath(path) ? path : DEFAULT_PATH;
}
