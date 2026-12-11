// Rich-text fields (RichTextEditor) store HTML. Some were plain text before they became rich (an NPC's backstory),
// so this turns plain text into paragraphs — keeping its line breaks — and leaves HTML as it is. Rendering still goes
// through sanitizeHtml; this never makes HTML safe.

const LOOKS_LIKE_HTML = /<\/?[a-z][a-z0-9]*(\s[^>]*)?>/i;

const escapeHtml = (s) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** HTML for the editor: '' stays '', HTML is unchanged, plain text becomes one <p> per paragraph (<br> per line). */
export function toRichHtml(value) {
  if (!value) return '';
  if (LOOKS_LIKE_HTML.test(value)) return value;
  return value
    .split(/\r?\n\s*\r?\n/)
    .map(para => `<p>${escapeHtml(para).replace(/\r?\n/g, '<br>')}</p>`)
    .join('');
}

/** What the editor reports for an empty document counts as empty. */
export function normalizeRichHtml(html) {
  return !html || html === '<p></p>' ? '' : html;
}
