// [[key]] <-> editor markup for the mail body editor. Kept free of Jodit so the tab and unit tests stay light.

const TOKEN = /\[\[([A-Za-z0-9_]+)\]\]/g;
// The ring keeps every badge visible on grey or tinted backgrounds (read-only fields, coloured blocks), not only white.
export const VAR_BADGE_CLASS =
  'mx-0.5 inline-block rounded bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-300 px-1.5 py-px align-baseline font-mono text-[11px] font-semibold';
// Marks a title we added to a conditional row so it is stripped again on the way out.
const HINT = 'data-if-hint';

/** Non-editable badge showing the variable's English key. */
export function variableNode(key: string): HTMLElement {
  const el = document.createElement('span');
  el.dataset.var = key;
  el.setAttribute('contenteditable', 'false');
  el.className = VAR_BADGE_CLASS;
  el.textContent = key;
  return el;
}

/**
 * `[[key]]` in text nodes -> badges; tokens inside attributes (href="[[x]]") stay raw.
 * Rows with `data-if` (server drops them when the variable is empty) get an explanatory tooltip.
 */
export function tokensToEditorHtml(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.parentElement?.closest('style,script,textarea,title')) texts.push(n as Text);
  }
  for (const text of texts) {
    const parts = text.data.split(TOKEN);
    if (parts.length === 1) continue;
    // split() with one capture group alternates [text, key, text, key, ...].
    text.replaceWith(...parts.flatMap((p, i): Array<Node | string> => (i % 2 ? [variableNode(p)] : p ? [p] : [])));
  }
  tpl.content.querySelectorAll<HTMLElement>('[data-if]:not([title])').forEach((el) => setCondition(el, el.dataset.if!.split(',')));
  return tpl.innerHTML;
}

/** Variables a row shows: badges plus tokens left raw in attributes (href="[[manage_url]]"). */
export function rowVariables(row: Element): string[] {
  const keys = [...row.querySelectorAll<HTMLElement>('[data-var]')].map((el) => el.dataset.var!);
  for (const m of row.outerHTML.matchAll(TOKEN)) keys.push(m[1]!);
  return [...new Set(keys)];
}

/**
 * Sets (keys) or clears (null / []) the server's hide-when-empty condition on a row (`data-if="a,b"`: hidden only
 * when every value is empty), with the editor-only tooltip.
 */
export function setCondition(el: HTMLElement, keys: string[] | null): void {
  if (keys?.length) {
    el.dataset.if = keys.join(',');
    el.title = `${keys.join(', ')} 값이 ${keys.length > 1 ? '모두 ' : ''}없으면 메일에서 숨김`;
    el.setAttribute(HINT, '');
    return;
  }
  el.removeAttribute('data-if');
  if (el.hasAttribute(HINT)) el.removeAttribute('title');
  el.removeAttribute(HINT);
}

/** Badges -> `[[key]]`, added tooltips removed; everything else is serialized as the browser has it. */
export function editorHtmlToTokens(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  tpl.content.querySelectorAll<HTMLElement>('[data-var]').forEach((el) => el.replaceWith(`[[${el.dataset.var}]]`));
  tpl.content.querySelectorAll(`[${HINT}]`).forEach((el) => {
    el.removeAttribute('title');
    el.removeAttribute(HINT);
  });
  return tpl.innerHTML;
}

/** Plain text with `[[key]]` -> text nodes + badges (single-line subject field; no HTML is parsed). */
export function plainTokensToNodes(text: string): Node[] {
  return text.split(TOKEN).flatMap((p, i): Node[] => (i % 2 ? [variableNode(p)] : p ? [document.createTextNode(p)] : []));
}

/** Subject field DOM -> plain text with `[[key]]`; any stray markup contributes only its text. */
export function nodesToPlainTokens(root: Node): string {
  let out = '';
  root.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += (n as Text).data;
    else if (n instanceof HTMLElement && n.dataset.var) out += `[[${n.dataset.var}]]`;
    else if (n instanceof HTMLElement && n.tagName !== 'BR') out += nodesToPlainTokens(n);
  });
  return out.replace(/[\r\n​﻿]/g, '').replace(/ /g, ' ');
}
