import { describe, it, expect } from 'vitest';
import { normalizeRichHtml, toRichHtml } from './richText';

describe('toRichHtml', () => {
  it('leaves empty values empty', () => {
    expect(toRichHtml(null)).toBe('');
    expect(toRichHtml('')).toBe('');
  });

  it('keeps HTML unchanged', () => {
    expect(toRichHtml('<p>Born in <strong>exile</strong></p>')).toBe('<p>Born in <strong>exile</strong></p>');
  });

  it('turns plain text into paragraphs, keeping single line breaks', () => {
    expect(toRichHtml('First line\nsecond line\n\nNew paragraph'))
      .toBe('<p>First line<br>second line</p><p>New paragraph</p>');
  });

  it('escapes plain text that only looks like markup characters', () => {
    expect(toRichHtml('5 < 7 & "quotes"')).toBe('<p>5 &lt; 7 &amp; &quot;quotes&quot;</p>');
  });
});

describe('normalizeRichHtml', () => {
  it("treats the editor's empty document as empty", () => {
    expect(normalizeRichHtml('<p></p>')).toBe('');
    expect(normalizeRichHtml(undefined)).toBe('');
    expect(normalizeRichHtml('<p>x</p>')).toBe('<p>x</p>');
  });
});
