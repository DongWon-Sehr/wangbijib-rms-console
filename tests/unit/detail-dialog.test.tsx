import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { DetailDialog, recordRows } from '../../src/components/ui/DetailDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('DetailDialog', () => {
  it('renders long values in full (no truncation), pretty JSON, and closes on ESC', () => {
    const long = 'SMTP 550 mailbox unavailable; '.repeat(40);
    const record = { status: 'FAILED', errorMessage: long, meta: { a: 1 } };
    const onClose = vi.fn();
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => root.render(<DetailDialog title="t" rows={recordRows(record, { errorMessage: '오류' })} raw={record} onClose={onClose} />));

    const dd = Array.from(el.querySelectorAll('dd')).find((d) => d.textContent === long)!;
    expect(dd).toBeTruthy();
    expect(dd.className).toContain('whitespace-pre-wrap');
    expect(dd.className).not.toContain('truncate');
    expect(el.textContent).toContain('오류');
    expect(el.querySelector('pre')!.textContent).toBe(JSON.stringify(record, null, 2));

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalledOnce();
    act(() => root.unmount());
    el.remove();
  });
});
