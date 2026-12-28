// src/lib/jkai-head/rich.ts
//
// What jkai wrote, as a small tree the bubble can build with createElement. No
// HTML crosses: the script runs in every page and app of the owner's, so a
// model's words must never be able to become markup of their own. PURE.

import { marked, type Token, type Tokens } from 'marked';

/** Words, or [tag, children, address]. The bubble makes no tag that is not in `TAGS`. */
export type Rich = string | [tag: string, kids: Rich[], href?: string];
export const TAGS = ['p', 'h', 'b', 'i', 's', 'a', 'code', 'pre', 'ul', 'ol', 'li', 'quote', 'hr', 'br', 'table', 'tr', 'th', 'td'] as const;

const MAX_NODES = 3000;

/** The marked lexer escapes some of its text; this is only ever text here. */
const words = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

const safe = (href: string): string | null => (/^https?:\/\//i.test(href) || /^\/(?![/\\])/.test(href) || /^mailto:/i.test(href) ? href : null);

export function rich(md: string): Rich[] {
  let left = MAX_NODES;
  const all = (ts: Token[] | undefined): Rich[] => (ts ?? []).flatMap(one);
  const inside = (t: { tokens?: Token[]; text?: string }): Rich[] => (t.tokens?.length ? all(t.tokens) : t.text ? [words(t.text)] : []);
  const row = (cells: Tokens.TableCell[], tag: 'th' | 'td'): Rich => ['tr', cells.map((c): Rich => [tag, inside(c)])];
  function one(t: Token): Rich[] {
    if (left-- <= 0) return [];
    switch (t.type) {
      case 'space': case 'def': return [];
      case 'heading': return [['h', inside(t as Tokens.Heading)]];
      case 'paragraph': return [['p', inside(t as Tokens.Paragraph)]];
      case 'strong': return [['b', inside(t as Tokens.Strong)]];
      case 'em': return [['i', inside(t as Tokens.Em)]];
      case 'del': return [['s', inside(t as Tokens.Del)]];
      case 'codespan': return [['code', [words((t as Tokens.Codespan).text)]]];
      case 'code': return [['pre', [(t as Tokens.Code).text]]];
      case 'blockquote': return [['quote', inside(t as Tokens.Blockquote)]];
      case 'hr': return [['hr', []]];
      case 'br': return [['br', []]];
      case 'link': case 'image': {
        const to = safe((t as Tokens.Link).href);
        const kids = t.type === 'image' ? [words((t as Tokens.Image).text || 'Picture')] : inside(t as Tokens.Link);
        return to ? [['a', kids, to]] : kids;
      }
      case 'list': return [[(t as Tokens.List).ordered ? 'ol' : 'ul', (t as Tokens.List).items.map((i): Rich => ['li', [...(i.task ? [i.checked ? '☑ ' : '☐ '] : []), ...all(i.tokens)]])]];
      case 'table': return [['table', [row((t as Tokens.Table).header, 'th'), ...(t as Tokens.Table).rows.map((r) => row(r, 'td'))]]];
      case 'text': return inside(t as Tokens.Text);
      // Anything else, raw HTML among it, is shown as the characters it is.
      default: return 'raw' in t && t.raw.trim() ? [t.raw] : [];
    }
  }
  return all(marked.lexer(md, { gfm: true, breaks: true }));
}
