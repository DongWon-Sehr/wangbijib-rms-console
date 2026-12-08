import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { nodesToPlainTokens, plainTokensToNodes, variableNode } from './mailTokens';

export interface TokenInputHandle {
  insertVariable: (key: string) => void;
}

interface Props {
  value: string;
  onChange: (text: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  maxLength?: number;
  ariaLabel?: string;
  testId?: string;
  onFocus?: () => void;
  ref?: Ref<TokenInputHandle>;
}

/**
 * Single-line plain-text field that shows `[[key]]` as badges (mail subject). No formatting, no line breaks,
 * plain-text paste; the value is text + tokens (characters like & and < stay characters).
 */
export function TokenInput({ value, onChange, readOnly = false, placeholder, maxLength = 200, ariaLabel, testId, onFocus, ref }: Props) {
  const elRef = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);

  const render = (text: string) => {
    elRef.current!.replaceChildren(...plainTokensToNodes(text));
    lastEmitted.current = text;
  };

  // Outside changes only (load, revert); our own edits must not re-render under the caret.
  useEffect(() => {
    if (value !== lastEmitted.current) render(value);
  }, [value]);

  useEffect(() => {
    const onSel = () => {
      const sel = document.getSelection();
      if (sel?.rangeCount && elRef.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  const emit = () => {
    const el = elRef.current!;
    const text = nodesToPlainTokens(el);
    if (text.length > maxLength) {
      render(lastEmitted.current ?? ''); // reject the edit rather than silently cutting a token in half
      placeCaret(null);
      return;
    }
    if (!el.textContent) el.replaceChildren(); // let :empty show the placeholder again
    lastEmitted.current = text;
    onChange(text);
  };

  const placeCaret = (range: Range | null) => {
    const el = elRef.current!;
    let r = range && el.contains(range.startContainer) ? range : null;
    if (!r) {
      r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
    }
    const start = r.startContainer;
    const badge = (start instanceof Element ? start : start.parentElement)?.closest('[data-var]');
    if (badge && el.contains(badge)) r.setStartAfter(badge); // never nest inside a badge
    el.focus();
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
    return r;
  };

  useImperativeHandle(ref, () => ({
    insertVariable(key) {
      if (readOnly || (lastEmitted.current ?? '').length + key.length + 4 > maxLength) return;
      const r = placeCaret(savedRange.current);
      r.deleteContents();
      const badge = variableNode(key);
      r.insertNode(badge);
      r.setStartAfter(badge);
      r.collapse(true);
      const sel = document.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(r);
      emit();
    },
  }));

  return (
    <div
      ref={elRef}
      role="textbox"
      aria-label={ariaLabel}
      aria-multiline="false"
      aria-readonly={readOnly}
      aria-placeholder={placeholder}
      data-placeholder={placeholder}
      data-testid={testId}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      onInput={emit}
      onFocus={onFocus}
      onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      onPaste={(e) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain').replace(/\s*[\r\n]+\s*/g, ' ');
        document.execCommand('insertText', false, text);
      }}
      onDrop={(e) => e.preventDefault()}
      className={`block min-h-[38px] w-full overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-lg border border-stone-200 px-2.5 py-2 leading-5 outline-none focus:border-stone-400 empty:before:text-stone-400 empty:before:content-[attr(data-placeholder)] ${readOnly ? 'bg-stone-50 text-stone-600' : 'bg-white'}`}
    />
  );
}
