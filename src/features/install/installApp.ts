import { useSyncExternalStore } from 'react';

// Chromium-only event (Chrome/Edge/Samsung Internet); Safari and Firefox never fire it, iOS has no install API.
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export type InstallPlatform = 'ios-safari' | 'ios-other' | 'android' | 'desktop';

/** iPadOS 13+ reports a Mac UA, so touch points tell it apart; every other iOS browser (Chrome, kakao in-app…) is `ios-other`. */
export function installPlatform(ua: string, maxTouchPoints: number): InstallPlatform {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (ios) return /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|KAKAOTALK|NAVER|DaumApps|Whale|Line\/|Instagram|FBA[NV]/.test(ua) ? 'ios-safari' : 'ios-other';
  return /Android/.test(ua) ? 'android' : 'desktop';
}

let deferred: InstallPromptEvent | null = null;
let installed = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

/** Called once from main.tsx: the event can fire before the My menu ever mounts. */
export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useInstallApp() {
  useSyncExternalStore(subscribe, () => version);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return {
    hidden: standalone || installed,
    platform: installPlatform(navigator.userAgent, navigator.maxTouchPoints),
    canPrompt: deferred !== null,
    // A prompt event works once; Chrome fires a new one later if the user dismissed it.
    prompt: async () => {
      const e = deferred;
      if (!e) return;
      deferred = null;
      emit();
      await e.prompt();
      if ((await e.userChoice).outcome === 'accepted') {
        installed = true;
        emit();
      }
    },
  };
}
