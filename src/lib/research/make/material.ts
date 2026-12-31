/** What a made thing is made from: runs' answers, findings and pages, with one set of citation numbers. PURE. */
import { CITATION, listed, outsideCode } from '../marks';

export interface Cite {
  n: number;
  /** Empty for one of the owner's files, which has no address to give. */
  url: string;
  title: string;
  publisher: string | null;
  date: string | null;
  private: boolean;
}

export interface Finding {
  id: string;
  sessionId: string;
  content: string;
  standing: string;
  date: string | null;
  quotes: Array<{ n: number; text: string; stance: string }>;
  /** The pages that bear it out. */
  cites: number[];
  /** The pages that speak against it: never cited as if they agreed. */
  against: number[];
  /** Rests, even in part, on a file of the owner's. */
  private: boolean;
}

export interface RunPart {
  id: string;
  topic: string;
  /** True when the run read any of the owner's files. */
  private: boolean;
  summary: string;
  answer: string;
  sections: Array<{ title: string; markdown: string }>;
  tables: Array<{ title: string; columns: string[]; rows: string[][] }>;
  disputes: string[];
  openQuestions: string[];
  wouldChange: string[];
}

export interface Material {
  runs: RunPart[];
  findings: Finding[];
  sources: Cite[];
}

/** Move a run's [n] on to the shared numbering; a number with no page is taken out. */
export const renumber = (markdown: string, map: ReadonlyMap<number, number>): string =>
  outsideCode(markdown, (text) =>
    text.replace(CITATION, (_, inner: string) => {
      const to = [...new Set(listed(inner).map((n) => map.get(n)).filter((n) => n !== undefined))];
      return to.length ? `[${to.join(', ')}]` : '';
    }),
  );

/**
 * What may leave the owner's own screen: a shared page, or material sent to
 * another app. A run that read his files may have written them into its answer,
 * so its prose goes too, not only the findings.
 */
export function publicOnly(m: Material): Material {
  const open = new Set(m.sources.filter((s) => !s.private).map((s) => s.n));
  const findings = m.findings.filter((f) => !f.private);
  return {
    runs: m.runs.map((r) =>
      r.private ? { ...r, summary: '', answer: '', sections: [], tables: [], disputes: [], openQuestions: [], wouldChange: [] } : r,
    ),
    findings: findings.map((f) => ({ ...f, cites: f.cites.filter((n) => open.has(n)), against: f.against.filter((n) => open.has(n)) })),
    sources: m.sources.filter((s) => open.has(s.n)),
  };
}

/** A quotation short enough to be quoted: under forty words. */
export function clip(quote: string, max = 39): string {
  const words = quote.replace(/\s+/g, ' ').trim().split(' ');
  return words.length <= max ? words.join(' ') : `${words.slice(0, max).join(' ')}…`;
}

export const STANDING_WORDS: Record<string, string> = {
  agreed: 'Agreed by separate sources',
  single: 'One source',
  disputed: 'Disputed',
  contradicted: 'Contradicted',
};

export const sayDate = (iso: string): string => {
  const d = new Date(iso);
  // A bare year or month is stored as its first day.
  const first = d.getUTCDate() === 1;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    year: 'numeric',
    ...(first && d.getUTCMonth() === 0 ? {} : { month: 'long', ...(first ? {} : { day: 'numeric' }) }),
  }).format(d);
};
