/**
 * What a stranger holding a share link is shown of a run: an allow-list, built
 * field by field, so that nothing new on a run appears on the public page unasked.
 */
import { citedNumbers } from '$lib/research/steps/citations';
import type { RunReport } from '$lib/research/view.server';

export const QUOTE_LIMIT = 220;
const QUOTES_PER_SOURCE = 2;

export interface PublicSource {
  number: number;
  url: string;
  title: string;
  publisher: string | null;
  publishedAt: string | null;
  quotes: string[];
}

export interface PublicReport {
  question: string;
  /** When the run finished, or else when it was started. */
  date: string;
  note: string | null;
  summary: string;
  answer: string;
  sections: RunReport['sections'];
  tables: RunReport['tables'];
  disputes: string[];
  sources: PublicSource[];
}

interface Given {
  topic: string;
  status: string;
  createdAt: Date;
  completedAt: Date | null;
  report: RunReport | null;
  sources: Array<{ id: string; number: number; url: string; title: string; publisher: string | null; publishedAt: string | null }>;
  /** Quotes behind findings that have not been dismissed. */
  quotes: Array<{ sourceId: string; quote: string }>;
  dismissed: ReadonlySet<string>;
}

const NOTES: Record<string, string> = {
  draft: 'This research has not started yet.',
  working: 'This research is still going, so what you read here may change.',
  resting: 'This research is still being kept up to date, so what you read here may change.',
  paused: 'This research is paused and may not be finished.',
  partial: 'This research finished with gaps.',
  failed: 'This research did not finish.',
  cancelled: 'This research was stopped early.',
};

export function shortQuote(quote: string): string {
  const text = quote.replace(/\s+/g, ' ').trim();
  if (text.length <= QUOTE_LIMIT) return text;
  const cut = text.slice(0, QUOTE_LIMIT);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > QUOTE_LIMIT / 2 ? space : QUOTE_LIMIT)}…`;
}

export function publicReport(run: Given): PublicReport {
  const r = run.report;
  const summary = r?.summary ?? '';
  const answer = r && r.answer !== summary ? r.answer : '';
  const sections = (r?.sections ?? []).filter((s) => s.markdown);
  const tables = r?.tables ?? [];
  const disputes = (r?.disputes ?? [])
    .filter((d) => !d.factIds.length || d.factIds.some((id) => !run.dismissed.has(id)))
    .map((d) => d.headline);

  const quotes = new Map<string, string[]>();
  for (const q of run.quotes) {
    const list = quotes.get(q.sourceId) ?? [];
    const short = shortQuote(q.quote);
    if (short && list.length < QUOTES_PER_SOURCE && !list.includes(short)) list.push(short);
    quotes.set(q.sourceId, list);
  }

  // Web pages only: a file or a note of the owner's is never a link for anyone else.
  const web = run.sources.filter((s) => /^https?:\/\//i.test(s.url));
  const cited = new Set([summary, answer, ...sections.map((s) => s.markdown), ...tables.flatMap((t) => t.rows.flat()), ...disputes].flatMap(citedNumbers));
  const used = web.filter((s) => cited.has(s.number) || quotes.has(s.id));
  // An older run may have kept its pages and cited none by number.
  const listed = used.length ? used : web;

  return {
    question: run.topic,
    date: (run.completedAt ?? run.createdAt).toISOString(),
    note: NOTES[run.status] ?? null,
    summary,
    answer,
    sections,
    tables,
    disputes,
    sources: listed.map((s) => ({
      number: s.number,
      url: s.url,
      // A page with no title is stored under its address.
      title: s.title || s.url,
      publisher: s.publisher,
      publishedAt: s.publishedAt,
      quotes: quotes.get(s.id) ?? [],
    })),
  };
}
