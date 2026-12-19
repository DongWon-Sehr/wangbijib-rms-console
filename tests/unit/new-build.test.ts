import { afterEach, describe, expect, it, vi } from 'vitest';
import { isNewBuildServed } from '../../src/utils/newBuild';

const page = (bundle: string) => `<html><head><script type="module" crossorigin src="${bundle}"></script></head></html>`;

describe('isNewBuildServed', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    vi.unstubAllGlobals();
  });
  const serve = (body: string, ok = true) =>
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok, text: async () => body })));

  it('detects a deploy: index.html points at another bundle', async () => {
    document.head.innerHTML = page('/assets/index-OLD.js');
    serve(page('/assets/index-NEW.js'));
    expect(await isNewBuildServed()).toBe(true);
  });

  it('same bundle, error responses and dev (no /assets/) do not reload', async () => {
    document.head.innerHTML = page('/assets/index-OLD.js');
    serve(page('/assets/index-OLD.js'));
    expect(await isNewBuildServed()).toBe(false);
    serve('', false);
    expect(await isNewBuildServed()).toBe(false);
    document.head.innerHTML = page('/src/main.tsx');
    serve(page('/src/main.tsx'));
    expect(await isNewBuildServed()).toBe(false);
  });
});
