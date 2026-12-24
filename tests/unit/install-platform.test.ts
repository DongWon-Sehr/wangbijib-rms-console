import { describe, expect, it } from 'vitest';
import { installPlatform } from '../../src/features/install/installApp';

const ios = (tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;

describe('installPlatform', () => {
  it('tells iOS Safari from other iOS browsers and in-app views', () => {
    expect(installPlatform(ios('Version/18.5 Mobile/15E148 Safari/604.1'), 5)).toBe('ios-safari');
    expect(installPlatform(ios('CriOS/138.0 Mobile/15E148 Safari/604.1'), 5)).toBe('ios-other');
    expect(installPlatform(ios('FxiOS/140.0 Mobile/15E148 Safari/605.1.15'), 5)).toBe('ios-other');
    expect(installPlatform(ios('EdgiOS/138.0 Version/18.0 Mobile/15E148 Safari/604.1'), 5)).toBe('ios-other');
  });
  it('in-app browsers on iOS and Android must reopen in the default browser', () => {
    expect(installPlatform(ios('Mobile/15E148 KAKAOTALK 25.6.0'), 5)).toBe('in-app');
    expect(installPlatform(ios('Mobile/15E148 NAVER(inapp; search; 2000; 12.10.1)'), 5)).toBe('in-app');
    expect(installPlatform('Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36;KAKAOTALK 2511020', 5)).toBe('in-app');
    expect(installPlatform('Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36 Instagram 350.0', 5)).toBe('in-app');
  });
  it('treats an iPad with a Mac UA as iOS, a real Mac as desktop', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
    expect(installPlatform(mac, 5)).toBe('ios-safari');
    expect(installPlatform(mac, 0)).toBe('desktop');
  });
  it('Android and desktop Chromium', () => {
    expect(installPlatform('Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36', 5)).toBe('android');
    expect(installPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36', 0)).toBe('desktop');
  });
});
