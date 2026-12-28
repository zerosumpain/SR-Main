// The readable text of a Gmail message.
//
// `fetchMessage` returns the `text/plain` and `text/html` halves separately. A
// lot of mail has no plain half at all, so a reader that looks only at
// `bodyText` sees an empty message and no error. SR-Jkai-Core's mail reader
// (`messageBodyText` in its gmail-ingest) takes the same fallback.
import sanitizeHtml from 'sanitize-html';

/** HTML mail as plain text: block tags become line breaks, styles and scripts go. */
export function htmlToPlainText(html: string | null | undefined): string {
  const source = (html ?? '').trim();
  if (!source) return '';

  const spaced = source
    .replace(/<(?:br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|tr|li|h[1-6]|blockquote|table|section|article)>/gi, '\n');

  // sanitize-html returns safe HTML, not text: these stay escaped. `&amp;` goes
  // last, so an escaped "&amp;lt;" is not decoded twice.
  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    // Invisible padding that marketing mail uses to fill the preview line.
    .replace(/[\u00ad\u034f\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/^ | $/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Without its links. A marketing email's plain half is mostly tracking addresses
 * of five hundred characters each, so cut to a length it is links and nothing
 * else: the offer's last day and its terms are at the bottom.
 */
export const withoutLinks = (text: string): string =>
  text.replace(/[[(<]?https?:\/\/[^\s\])>]+[\])>]?/g, '').replace(/[ \t]+/g, ' ').replace(/^ | $/gm, '').replace(/\n{3,}/g, '\n\n').trim();

/** The plain text when the sender wrote any, else the HTML half as text. */
export function readableBody(msg: { bodyText?: string; bodyHtml?: string }): string {
  return msg.bodyText?.trim() ? msg.bodyText : htmlToPlainText(msg.bodyHtml);
}
