import { describe, expect, it } from 'vitest';
import {
  editorHtmlToTokens,
  nodesToPlainTokens,
  plainTokensToNodes,
  rowVariables,
  setCondition,
  tokensToEditorHtml,
} from '../../src/components/ui/mailTokens';

describe('mail body token <-> editor markup', () => {
  it('badges tokens in text nodes only, leaving attribute tokens raw', () => {
    const html = tokensToEditorHtml('<p>Hi [[customer_name]], <a href="[[manage_url]]" style="color:#fff">Manage</a></p>');
    expect(html).toContain('<span data-var="customer_name" contenteditable="false"');
    expect(html).toContain('href="[[manage_url]]"');
    expect(html).not.toContain('[[customer_name]]');
  });

  it('shows legacy block tokens as plain badges', () => {
    const html = tokensToEditorHtml('<p>[[reservation_details]]</p>[[manage_button]]');
    expect(html.match(/<span data-var=/g)).toHaveLength(2);
  });

  it('round-trips preset HTML (table, data-if rows, inline styles) and leaves no editor markup', () => {
    const src =
      '<h2 style="margin:0 0 8px">Booked</h2><table role="presentation" style="width:100%"><tbody><tr><td style="padding:8px">Reservation Code</td><td><strong>[[reservation_code]]</strong></td></tr><tr data-if="notes"><td>Special Request</td><td>[[notes]]</td></tr></tbody></table><p style="margin:20px 0"><a href="[[manage_url]]" style="background:#8b2635">Manage / Modify Reservation</a></p>[[deposit_notice]]';
    const editor = tokensToEditorHtml(src);
    expect(editor.match(/data-var=/g)).toHaveLength(3);
    expect(editor).toContain('title="notes 값이 없으면 메일에서 숨김"');
    const back = editorHtmlToTokens(editor);
    expect(back).toBe(src);
    expect(back).not.toMatch(/data-var|contenteditable|data-if-hint|title=/);
  });

  it('keeps an author-written title on a data-if row', () => {
    const src = '<table><tbody><tr data-if="notes" title="mine"><td>[[notes]]</td></tr></tbody></table>';
    expect(editorHtmlToTokens(tokensToEditorHtml(src))).toBe(src);
  });

  it('does not touch tokens inside <style>', () => {
    const src = '<style>.x::after{content:"[[pax]]"}</style><p>[[pax]]</p>';
    expect(tokensToEditorHtml(src).match(/data-var=/g)).toHaveLength(1);
  });
});

describe('subject plain text <-> badges', () => {
  it('round-trips text with tokens and keeps & < > as characters (no HTML parsing)', () => {
    const div = document.createElement('div');
    const text = '[Wangbijib] <b>Hi</b> & [[customer_name]] ([[reservation_code]])';
    div.replaceChildren(...plainTokensToNodes(text));
    expect(div.querySelectorAll('[data-var]')).toHaveLength(2);
    expect(div.querySelector('b')).toBeNull();
    expect(nodesToPlainTokens(div)).toBe(text);
  });

  it('flattens stray markup and line breaks to plain text', () => {
    const div = document.createElement('div');
    div.innerHTML = 'A&nbsp;<b>bold</b><br>B <span data-var="pax" contenteditable="false">pax</span>';
    expect(nodesToPlainTokens(div)).toBe('A boldB [[pax]]');
  });

  it('row hide condition: uses the row\'s own variables (badges + attribute tokens), saves only data-if', () => {
    const table = document.createElement('table');
    table.innerHTML = tokensToEditorHtml('<tbody><tr><td>[[reservation_date]] · [[reservation_time]] <a href="[[manage_url]]">x</a></td></tr></tbody>');
    const row = table.querySelector('tr')!;
    expect(rowVariables(row)).toEqual(['reservation_date', 'reservation_time', 'manage_url']);
    setCondition(row, rowVariables(row));
    expect(row.title).toBe('reservation_date, reservation_time, manage_url 값이 모두 없으면 메일에서 숨김');
    expect(editorHtmlToTokens(table.innerHTML)).toContain('<tr data-if="reservation_date,reservation_time,manage_url">');
    setCondition(row, null);
    expect(editorHtmlToTokens(table.innerHTML)).toContain('<tr><td>');
  });
});
