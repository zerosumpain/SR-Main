/** The words and the pure working-out behind Studio and Things made. No server imports. */
import type { cardOf } from '$lib/research/make.server';
import type { gather } from '$lib/research/studio.server';

export type Thing = ReturnType<typeof cardOf>;
export type Found = Awaited<ReturnType<typeof gather>>[number];

export const KIND_WORDS: Record<string, string> = {
  'report-docx': 'Report (Word)', 'report-md': 'Report (text)', microsite: 'Page', chart: 'Chart', timeline: 'Timeline',
  network: 'Network', drawing: 'Drawing', casebook: 'Casebook pack', audio: 'To listen to', draft: 'Draft',
};

export const pending = (t: Pick<Thing, 'status'>) => t.status === 'queued' || t.status === 'working';

/** A Casebook pack that is `working` with a sentence is waiting for the owner, not broken. */
export function stateWords(t: Pick<Thing, 'status' | 'error'>): string {
  if (t.status === 'queued') return 'Waiting to be made';
  if (t.status === 'working') return t.error ? 'Waiting for you' : 'Being made';
  return t.status === 'failed' ? 'Could not be made' : 'Ready';
}

export const DRAFT_FORMS = [
  { id: 'briefing', label: 'Briefing' },
  { id: 'blog', label: 'Blog draft' },
  { id: 'talking-points', label: 'Talking points' },
  { id: 'submission', label: 'Submission' },
  { id: 'letter', label: 'Letter' },
  { id: 'summary', label: 'Summary for a named reader' },
  { id: 'options-paper', label: 'Options paper' },
  { id: 'questions', label: 'Questions to ask' },
] as const;

export const LENGTHS = [
  { words: 200, label: 'Short, about 200 words' },
  { words: 500, label: 'Middling, about 500 words' },
  { words: 1200, label: 'Long, about 1,200 words' },
] as const;

export interface DraftSource { n: number; title: string; url: string | null; date: string | null }
export interface Paragraph { heading: string | null; text: string; cites: number[]; against: number[] }

/**
 * A written draft or report taken apart: its paragraphs with the numbers each
 * rests on, its list of sources, and the closing note.
 */
export function readDraft(markdown: string): { paragraphs: Paragraph[]; sources: DraftSource[]; note: string } {
  const [body, listed = ''] = markdown.split(/\n## Sources\n/);
  const sources: DraftSource[] = [];
  const notes: string[] = [];
  for (const line of listed.split('\n')) {
    const m = /^(\d+)\.\s+(.*?)(?:\s+\(([^()]*)\))?$/.exec(line.trim());
    if (!m) {
      if (line.trim()) notes.push(line.trim());
      continue;
    }
    const link = /^\[(.*)\]\((https?:[^)]*)\)$/.exec(m[2]);
    sources.push({ n: Number(m[1]), title: link ? link[1] : m[2], url: link ? link[2] : null, date: m[3] ?? null });
  }
  const paragraphs: Paragraph[] = [];
  let heading: string | null = null;
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  // With no sources listed, the closing note is the last line of the body.
  if (!listed && lines.at(-1)?.startsWith('Drafted by software')) notes.push(lines.pop()!);
  for (const line of lines) {
    const head = /^#{1,6}\s+(.*)$/.exec(line);
    if (head) {
      if (heading) paragraphs.push({ heading, text: '', cites: [], against: [] });
      heading = head[1];
      continue;
    }
    const marked = /(?:\s*\[([\d,\s]+)\])?(?:\s*\(against: ([\d,\s]+)\))?$/.exec(line)!;
    const numbers = (list = '') => list.split(',').map(Number).filter(Boolean);
    paragraphs.push({
      heading,
      text: line.slice(0, marked.index).replace(/\*\*/g, ''),
      cites: numbers(marked[1]),
      against: numbers(marked[2]),
    });
    heading = null;
  }
  if (heading) paragraphs.push({ heading, text: '', cites: [], against: [] });
  return { paragraphs, sources, note: notes.join(' ') };
}

/** A paragraph cut into the parts that rest on something and the sentences that do not. */
export function markUnsupported(text: string, unsupported: string[]): Array<{ text: string; bare: boolean }> {
  const spans: Array<[number, number]> = [];
  for (const sentence of unsupported) {
    // The server's sentence splitter drops the full stop of "e.g." and the like.
    const pattern = sentence.replace(/\*\*/g, '').trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\b(e\\\.g|i\\\.e|etc|vs|cf|al|Dr|Mr|Mrs|Ms|Prof|St|No|pp?|approx)(?=\s)/gi, '$1\\.?')
      .replace(/\s+/g, '\\s+');
    const at = pattern ? new RegExp(pattern).exec(text) : null;
    if (at) spans.push([at.index, at.index + at[0].length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out: Array<{ text: string; bare: boolean }> = [];
  let done = 0;
  for (const [from, to] of spans) {
    if (to <= done) continue;
    const start = Math.max(from, done);
    if (start > done) out.push({ text: text.slice(done, start), bare: false });
    out.push({ text: text.slice(start, to), bare: true });
    done = to;
  }
  if (done < text.length) out.push({ text: text.slice(done), bare: false });
  return out;
}

/** What the picked findings are made of. */
export function analyse(picked: Found[]) {
  const count = (key: (f: Found) => string) => {
    const out = new Map<string, number>();
    for (const f of picked) out.set(key(f), (out.get(key(f)) ?? 0) + 1);
    return [...out].map(([label, n]) => ({ label, n }));
  };
  const byStanding = count((f) => f.standing);
  const years = count((f) => (f.date && !f.date.startsWith('1970-01-01') ? f.date.slice(0, 4) : ''));
  return {
    byRun: count((f) => f.topic).sort((a, b) => b.n - a.n),
    byStanding: byStanding.sort((a, b) => b.n - a.n),
    byYear: years.filter((y) => y.label).sort((a, b) => a.label.localeCompare(b.label)),
    undated: years.find((y) => !y.label)?.n ?? 0,
    disagree: picked.filter((f) => f.standing === 'disputed' || f.standing === 'contradicted'),
  };
}

export const move = <T>(list: T[], from: number, by: -1 | 1): T[] => {
  const to = from + by;
  if (to < 0 || to >= list.length) return list;
  const out = [...list];
  [out[from], out[to]] = [out[to], out[from]];
  return out;
};

/** A browser's voice stops part way through a long passage, so it is given a sentence or two at a time. */
export function speechPieces(text: string, max = 200): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.trim())) {
    const parts = sentence.length > max ? (sentence.match(new RegExp(`.{1,${max}}(\\s|$)|\\S+`, 'g')) ?? [sentence]) : [sentence];
    for (const p of parts.map((x) => x.trim())) {
      if (out.length && out.at(-1)!.length + p.length < max) out[out.length - 1] += ` ${p}`;
      else out.push(p);
    }
  }
  return out;
}
