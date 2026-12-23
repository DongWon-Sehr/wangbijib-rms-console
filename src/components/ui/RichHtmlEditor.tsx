import { Jodit } from 'jodit';
import { MODE_SOURCE } from 'jodit/esm/core/constants.js';
import 'jodit/esm/plugins/clean-html/clean-html.js';
import 'jodit/esm/plugins/fullsize/fullsize.js';
import 'jodit/esm/plugins/hr/hr.js';
import 'jodit/esm/plugins/justify/justify.js';
import 'jodit/esm/plugins/paste/paste.js';
import 'jodit/esm/plugins/resize-cells/resize-cells.js';
// select (fires clickTd/mousedownTd) + select-cells raise the cell popup (add/delete rows and columns, merge);
// neither is in Jodit's default plugin set, which is why the table tools never appeared.
import 'jodit/esm/plugins/select/select.js';
import 'jodit/esm/plugins/select-cells/select-cells.js';
import 'jodit/esm/plugins/table-keyboard-navigation/table-keyboard-navigation.js';
import 'jodit/esm/plugins/source/source.js';
import 'jodit/es2021/jodit.min.css';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import {
  editorHtmlToTokens,
  nodesToPlainTokens,
  plainTokensToNodes,
  rowVariables,
  setCondition,
  tokensToEditorHtml,
  variableNode,
} from './mailTokens';

/** Editable HTML snippet offered in the toolbar's 블록 menu (GET /admin/mail-template-presets). */
export interface MailPreset {
  key: string;
  name: string;
  html: string;
}

export interface RichHtmlEditorHandle {
  insertVariable: (key: string) => void;
  /** Current value, flushing Jodit's debounced sync (call before saving so the last keystrokes are included). */
  getValue: () => string | undefined;
}

interface Props {
  value: string;
  onChange: (html: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  presets?: MailPreset[];
  ref?: Ref<RichHtmlEditorHandle>;
  onFocus?: () => void;
}

const BUTTONS = [
  'paragraph', '|', 'bold', 'italic', 'underline', 'strikethrough', '|', 'brush', '|', 'left', 'center', 'right', '|',
  'ul', 'ol', '|', 'link', 'table', 'image', 'hr', 'presets', '|', 'eraser', '|', 'undo', 'redo', '|', 'source', 'fullsize',
];

/** Menu of presets; each inserts its HTML (as editable markup, tokens as badges) at the caret. */
function presetMenu(presets: MailPreset[], insert: (html: string) => void, close: () => void): HTMLElement | string {
  if (!presets.length) return '<div style="padding:8px 12px;font-size:12px;color:#78716c">사용할 수 있는 블록이 없습니다.</div>';
  const menu = document.createElement('div');
  menu.style.cssText = 'display:flex;flex-direction:column;min-width:220px;padding:4px';
  for (const p of presets) {
    const item = document.createElement('button');
    item.type = 'button';
    item.dataset.preset = p.key;
    item.title = p.name;
    item.style.cssText = 'display:flex;flex-direction:column;align-items:flex-start;padding:6px 10px;border-radius:6px;text-align:left;cursor:pointer';
    item.onmouseenter = () => (item.style.background = '#f5f5f4');
    item.onmouseleave = () => (item.style.background = '');
    item.innerHTML = `<span style="font:600 12px ui-monospace,monospace;color:#1c1917"></span><span style="font-size:11px;color:#78716c"></span>`;
    (item.children[0] as HTMLElement).textContent = p.key;
    (item.children[1] as HTMLElement).textContent = p.name;
    item.onclick = () => {
      close();
      insert(p.html);
    };
    menu.append(item);
  }
  return menu;
}

/**
 * Jodit WYSIWYG for mail bodies. Value in/out is HTML with `[[key]]` tokens; inside the editor they are badges
 * (inline) or non-editable previews (block variables), converted at Jodit's value boundary so the source view,
 * undo history and `change` all see tokens.
 */
// Rows of the cells marked in the table (the cell popup acts on them).
function selectedRows(editor: Jodit): HTMLTableRowElement[] {
  const table = editor.getInstance('Table', editor.o) as unknown as { getAllSelectedCells(): HTMLTableCellElement[] };
  return [...new Set(table.getAllSelectedCells().map((c) => c.closest('tr')))].filter((r) => r !== null);
}

// Placeholder shows only while the body has no text and no table/image/variable/button.
function markEmpty(jodit: Jodit, placeholder?: string) {
  const el = jodit.editor;
  if (placeholder !== undefined) el.setAttribute('data-placeholder', placeholder);
  el.toggleAttribute('data-empty', !el.textContent?.trim() && !el.querySelector('img,table,hr,a,[data-var]'));
}

/**
 * Jodit's link form keeps the URL in a plain <input>, which can only show `[[key]]` as raw text.
 * Hide it behind an editable one-line box that shows variables as badges and writes the raw
 * tokens back, so Jodit still reads `input.value` on submit.
 */
function showTokensAsBadges(input: HTMLInputElement) {
  if (input.dataset.tokenized) return;
  input.dataset.tokenized = '1';
  const box = document.createElement('div');
  box.contentEditable = 'true';
  box.className = `${input.className} mail-token-input`;
  box.setAttribute('role', 'textbox');
  box.setAttribute('aria-label', 'URL');
  box.append(...plainTokensToNodes(input.value));
  box.addEventListener('input', () => (input.value = nodesToPlainTokens(box)));
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // one line; Enter submits like the input did
    input.form?.requestSubmit();
  });
  box.addEventListener('paste', (e) => {
    e.preventDefault();
    document.execCommand('insertText', false, (e.clipboardData?.getData('text/plain') ?? '').replace(/\s+/g, ' '));
  });
  input.hidden = true;
  input.after(box);
}

export function RichHtmlEditor({ value, onChange, readOnly = false, placeholder, presets = [], ref, onFocus }: Props) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const joditRef = useRef<Jodit | null>(null);
  const lastEmitted = useRef<string | null>(null);
  const syncing = useRef(false);
  const savedRange = useRef<Range | null>(null);
  const handlers = useRef({ onChange, onFocus, presets });
  handlers.current = { onChange, onFocus, presets };

  // Toolbar popups and variable chips take focus away: put the caret back where it was (or at the end) first.
  const insertAtCaret = (content: string | Node) => {
    const jodit = joditRef.current;
    if (!jodit) return;
    let range = savedRange.current;
    if (!range || !jodit.editor.contains(range.startContainer)) {
      // setCursorIn() would descend into the last badge; insert at the editor's top level instead.
      range = jodit.ed.createRange();
      range.selectNodeContents(jodit.editor);
      range.collapse(false);
    }
    const start = range.startContainer;
    const badge = (start instanceof Element ? start : start.parentElement)?.closest('[data-var]');
    if (badge && jodit.editor.contains(badge)) range.setStartAfter(badge); // never nest inside a badge
    jodit.editor.focus();
    const sel = jodit.ed.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    if (typeof content === 'string') jodit.s.insertHTML(content);
    else jodit.s.insertNode(content, true, true);
  };

  useEffect(() => {
    syncing.current = true;
    const jodit = Jodit.make(areaRef.current!, {
      language: 'ko',
      // Jodit's own placeholder is an overlay positioned from computed margins: it lands on the card border and can
      // linger over loaded content. The body draws it with CSS instead (data-empty, see index.css).
      showPlaceholder: false,
      readonly: readOnly,
      toolbarAdaptive: false,
      toolbarSticky: false,
      buttons: BUTTONS,
      statusbar: false,
      showCharsCounter: false,
      showWordsCounter: false,
      showXPathInStatusbar: false,
      hidePoweredByJodit: true,
      minHeight: 320,
      editorClassName: 'mail-editor-body',
      // No external calls or uploads: plain textarea source view (default loads Ace from a CDN), images by URL only.
      sourceEditor: 'area',
      beautifyHTML: false,
      uploader: { url: '', insertImageAsBase64URI: false, showTabInFileSelector: false },
      // Link form: no class name / nofollow / new-tab fields, they mean nothing in a mail. Existing classes on links are left as is.
      link: { modeClassName: false as never /* typed 'input' | 'select'; falsy = no field */, noFollowCheckbox: false, openInNewTabCheckbox: false },
      askBeforePasteHTML: false,
      askBeforePasteFromWord: false,
      // Keep the author's markup (<b>, empty spacer cells) instead of Jodit's normalized form.
      cleanHTML: { replaceOldTags: false, fillEmptyParagraph: false, removeEmptyElements: false },
      controls: {
        paragraph: { list: { p: '본문', h1: '제목 1', h2: '제목 2' } },
        presets: {
          name: 'presets',
          text: '블록',
          tooltip: '블록 삽입 (예약 상세 표·관리 버튼 등, 넣은 뒤 자유롭게 수정)',
          popup: (_editor: unknown, _current: unknown, close: () => void) =>
            presetMenu(handlers.current.presets, (html) => insertAtCaret(tokensToEditorHtml(html)), close),
        },
        // Row toggle: hide the selected rows in the sent mail when the variables they show are all empty.
        hideIfEmpty: {
          name: 'hideIfEmpty',
          text: '값 없으면 숨김',
          tooltip: '이 행: 행에 든 변수 값이 없으면 메일에서 숨김 (다시 누르면 해제)',
          isActive: (editor: Jodit) => {
            const rows = selectedRows(editor);
            return rows.length > 0 && rows.every((r) => r.hasAttribute('data-if'));
          },
          isDisabled: (editor: Jodit) => !selectedRows(editor).some((r) => rowVariables(r).length),
          exec: (editor: Jodit) => {
            const rows = selectedRows(editor);
            const on = !rows.every((r) => r.hasAttribute('data-if'));
            rows.forEach((r) => setCondition(r, on ? rowVariables(r) : null));
            editor.synchronizeValues();
            editor.e.fire('updateToolbar');
          },
        },
      },
      popup: {
        ...Jodit.defaultOptions.popup,
        cells: [...(Jodit.defaultOptions.popup as { cells: unknown[] }).cells, '|', 'hideIfEmpty'],
      },
      events: {
        beforeSetNativeEditorValue: (data: { value: string }) => {
          data.value = tokensToEditorHtml(data.value);
        },
        afterGetValueFromEditor: (data: { value: string }) => {
          data.value = editorHtmlToTokens(data.value);
        },
      },
    } as Parameters<typeof Jodit.make>[1]);
    joditRef.current = jodit;
    jodit.value = value;
    markEmpty(jodit);
    lastEmitted.current = value;
    syncing.current = false;

    jodit.e.on('change', (html: string) => {
      markEmpty(jodit);
      if (syncing.current) return;
      lastEmitted.current = html;
      handlers.current.onChange(html);
    });
    jodit.e.on('focus', () => handlers.current.onFocus?.());
    // Jodit may finish building (and swap) its editing element after make(): mark it once it is ready.
    void jodit.waitForReady().then(() => {
      if (jodit.isDestructed) return; // resolved after cleanup destroyed it (page left, or StrictMode's dev remount)
      markEmpty(jodit, placeholder ?? '');
      jodit.e.on(jodit.editor, 'input', () => markEmpty(jodit)); // change is debounced; hide on the first keystroke
    });
    // Jodit adds bare <td>s for new columns and clones the row (attributes included) for new rows:
    // new cells take their row neighbour's inline style, new rows drop data-if so they are not hidden when empty.
    let tableBefore: Set<Element> | null = null;
    jodit.e.on('beforeCommand', (cmd: string) => {
      if (cmd.startsWith('table')) tableBefore = new Set(jodit.editor.querySelectorAll('tr,td,th'));
    });
    jodit.e.on('afterCommand', () => {
      if (!tableBefore) return;
      const before = tableBefore;
      tableBefore = null;
      jodit.editor.querySelectorAll('tr,td,th').forEach((el) => {
        if (before.has(el)) return;
        if (el.tagName === 'TR') ['data-if', 'data-if-hint', 'title'].forEach((a) => el.removeAttribute(a));
        else if (!el.getAttribute('style')) {
          const style = (el.previousElementSibling ?? el.nextElementSibling)?.getAttribute('style');
          if (style) el.setAttribute('style', style);
        }
      });
      jodit.synchronizeValues();
    });
    // Remember the caret so variable chips still know where to insert after focus moves away.
    const onSel = () => {
      const sel = jodit.ed.getSelection();
      if (sel?.rangeCount && jodit.editor.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
    };
    jodit.ed.addEventListener('selectionchange', onSel);
    // The link form is built on every open, and filled in before it is attached: catch it when it appears.
    const linkForms = new MutationObserver(() =>
      document.querySelectorAll<HTMLInputElement>('.jodit-ui-form input[data-ref="url_input"]').forEach(showTokensAsBadges),
    );
    linkForms.observe(document.body, { childList: true, subtree: true });
    return () => {
      linkForms.disconnect();
      jodit.ed.removeEventListener('selectionchange', onSel);
      jodit.destruct();
      joditRef.current = null;
    };
    // Built once; value/readOnly changes are pushed in by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outside changes only (load, revert, 기본값); our own edits come back as lastEmitted and must not move the caret.
  useEffect(() => {
    const jodit = joditRef.current;
    if (!jodit || value === lastEmitted.current) return;
    syncing.current = true;
    jodit.value = value;
    syncing.current = false;
    markEmpty(jodit);
    lastEmitted.current = value;
  }, [value]);

  useEffect(() => joditRef.current?.setReadOnly(readOnly), [readOnly]);

  useImperativeHandle(ref, () => ({
    getValue() {
      const jodit = joditRef.current;
      if (!jodit) return undefined;
      jodit.synchronizeValues();
      return jodit.value;
    },
    insertVariable(key) {
      const jodit = joditRef.current;
      if (!jodit || jodit.o.readonly) return;
      if (jodit.getMode() === MODE_SOURCE) return void jodit.s.insertHTML(`[[${key}]]`);
      insertAtCaret(variableNode(key));
    },
  }));

  return (
    <div data-testid="rich-editor">
      <textarea ref={areaRef} defaultValue={value} />
    </div>
  );
}
