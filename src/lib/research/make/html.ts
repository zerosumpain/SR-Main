/** Escaping, shared by the page and drawing templates. */
export const esc = (s: string): string =>
  s
    // Control characters are not allowed in HTML or SVG.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
