// BroadcastChannel('wbj-console-sync'): a logout or 401 in one tab sends every tab to /login (console-spec 5.3 5)).
const CHANNEL = 'wbj-console-sync';

export function broadcastLogout() {
  if (typeof BroadcastChannel === 'undefined') return;
  const bc = new BroadcastChannel(CHANNEL);
  bc.postMessage('logout');
  bc.close();
}

export function onLogoutBroadcast(handler: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const bc = new BroadcastChannel(CHANNEL);
  bc.onmessage = (e) => {
    if (e.data === 'logout') handler();
  };
  return () => bc.close();
}
