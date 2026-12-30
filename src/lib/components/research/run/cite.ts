/**
 * Research prose to HTML, with its citations as buttons.
 *
 * The text is written by a model from strangers' pages, so it goes through the
 * same sanitiser as the site's other Markdown before anything is added to it.
 * The only thing added afterwards is a button made of digits and an escaped title.
 */
import { Marked } from 'marked';
import { CITATION, listed } from '$lib/research/marks';
import { sanitizeChatHtml } from '$lib/security/sanitize-chat';

const marked = new Marked({ gfm: true, breaks: true });

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** `sources` maps a citation number to its page title. A bracket that names no page is the writer's own and stays as written. */
export function renderCited(text: string, sources: ReadonlyMap<number, string>, inline = false): string {
  if (!text) return '';
  const html = sanitizeChatHtml((inline ? marked.parseInline(text) : marked.parse(text)) as string);
  let shut = 0;
  return html
    .split(/(<[^>]*>)/)
    .map((part) => {
      if (part.startsWith('<')) {
        const tag = /^<(\/?)(a|code|pre)\b/i.exec(part);
        if (tag) shut = Math.max(0, shut + (tag[1] ? -1 : 1));
        return part;
      }
      if (shut) return part;
      return part.replace(CITATION, (whole, list: string) => {
        const numbers = listed(list);
        const known = numbers.filter((n) => sources.has(n)).length;
        if (!known) return whole;
        const shown = numbers.map((n) =>
          sources.has(n) ? `<button type="button" class="cite" data-cite="${n}" aria-label="Source ${n}: ${escape(sources.get(n)!)}">${n}</button>` : String(n),
        );
        return known === numbers.length ? shown.join('') : `[${shown.join(', ')}]`;
      });
    })
    .join('');
}
