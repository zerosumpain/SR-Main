/** The ChatGPT subscription's own web search: links only, no cash. */
import { askGrounded } from '../llm.server';
import type { SourceAdapter } from './adapter';
import { plain, tidy } from './text';

export const grounded: SourceAdapter = {
  id: 'grounded',
  label: 'Assisted web search',
  paid: false,
  minGapMs: 0,
  async search(q, o) {
    const res = await askGrounded({ question: q, signal: o.signal });
    return tidy(res.links.map((l) => ({ url: l.url, title: plain(l.title, 300) ?? l.url })), { limit: o.limit });
  },
};
