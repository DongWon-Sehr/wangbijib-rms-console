import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDialogLayer } from '../../src/components/ui/useDialogLayer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Dialog({ name, onEscape, trap = true }: { name: string; onEscape: () => void; trap?: boolean }) {
  const ref = useDialogLayer(true, onEscape, { trap });
  return (
    <div ref={ref} tabIndex={-1} data-testid={name}>
      <button type="button">{name}-first</button>
      <input aria-label={`${name}-input`} />
      <button type="button">{name}-last</button>
    </div>
  );
}

function press(key: string, shiftKey = false) {
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
  });
}

function byText(text: string) {
  return Array.from(document.querySelectorAll('button')).find((b) => b.textContent === text)!;
}

describe('useDialogLayer', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('ESC closes only the topmost layer, then the one below', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    function Harness() {
      const [innerOpen, setInnerOpen] = useState(true);
      return (
        <>
          <Dialog name="outer" onEscape={outer} />
          {innerOpen && (
            <Dialog
              name="inner"
              trap={false}
              onEscape={() => {
                inner();
                setInnerOpen(false);
              }}
            />
          )}
        </>
      );
    }
    act(() => root.render(<Harness />));
    press('Escape');
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    press('Escape');
    expect(outer).toHaveBeenCalledTimes(1);
    expect(inner).toHaveBeenCalledTimes(1);
  });

  it('focuses the first control, traps Tab, and restores focus on close', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();

    function Harness({ open }: { open: boolean }) {
      return open ? <Dialog name="dlg" onEscape={() => {}} /> : null;
    }
    act(() => root.render(<Harness open />));
    expect(document.activeElement).toBe(byText('dlg-first'));

    byText('dlg-last').focus();
    press('Tab');
    expect(document.activeElement).toBe(byText('dlg-first'));
    press('Tab', true);
    expect(document.activeElement).toBe(byText('dlg-last'));

    act(() => root.render(<Harness open={false} />));
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('removes the document listener when no layer is open', () => {
    const onEscape = vi.fn();
    act(() => root.render(<Dialog name="x" onEscape={onEscape} />));
    act(() => root.render(<></>));
    press('Escape');
    expect(onEscape).not.toHaveBeenCalled();
  });
});
