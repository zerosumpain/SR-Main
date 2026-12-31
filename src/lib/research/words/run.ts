/** The pure parts of the run page: what is counted, ordered, grouped and worded. */
import type { RunView } from '$lib/research/view.server';

type Finding = RunView['findings'][number];
type Source = RunView['sources'][number];
type Update = RunView['updates'][number];

export const STANDINGS = [
  { id: 'agreed', label: 'Several sources agree' },
  { id: 'single', label: 'One source' },
  { id: 'disputed', label: 'Disputed' },
  { id: 'contradicted', label: 'Contradicted' },
] as const;

export const standingLabel = (standing: string | null | undefined): string | null => STANDINGS.find((s) => s.id === standing)?.label ?? null;

const kept = (f: Finding) => !f.dismissed && !f.isCounter;

export const standingCounts = (findings: Finding[]) =>
  STANDINGS.map((s) => ({ ...s, n: findings.filter((f) => kept(f) && f.standing === s.id).length })).filter((s) => s.n);

/** The pages that back a finding and those that speak against it, each once. */
export function numbersOf(f: Pick<Finding, 'number' | 'evidence'>): { backing: number[]; against: number[] } {
  const of = (contradicts: boolean) => f.evidence.filter((e) => (e.stance === 'contradicts') === contradicts).map((e) => e.number);
  const tidy = (ns: Array<number | null>) => [...new Set(ns.filter((n): n is number => n !== null))].sort((a, b) => a - b);
  const against = tidy(of(true));
  // The page it was found on, unless that page has since been read as saying otherwise.
  return { backing: tidy([...of(false), against.includes(f.number ?? 0) ? null : f.number]), against };
}

export const SOURCE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'agree', label: 'Several agree' },
  { id: 'unread', label: 'Could not be read' },
] as const;
export type SourceFilter = (typeof SOURCE_FILTERS)[number]['id'];

export const unreadable = (s: Pick<Source, 'readState'>) => s.readState === 'unreadable';

/** Ids of sources that bear out a finding several sources agree on. */
export function agreeing(findings: Finding[]): Set<string> {
  const out = new Set<string>();
  for (const f of findings) if (kept(f) && f.standing === 'agreed') for (const e of f.evidence) if (e.stance !== 'contradicts') out.add(e.sourceId);
  return out;
}

/** New first, then the most used, then the latest read. */
export function pickSources(sources: Source[], findings: Finding[], filter: SourceFilter, text: string): Source[] {
  const q = text.trim().toLowerCase();
  const agree = filter === 'agree' ? agreeing(findings) : null;
  return sources
    .filter(
      (s) =>
        (filter !== 'new' || s.isNew) &&
        (filter !== 'unread' || unreadable(s)) &&
        (!agree || agree.has(s.id)) &&
        (!q || `${s.title} ${s.publisher ?? ''} ${s.url}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.findings - a.findings || (b.fetchedAt ?? '').localeCompare(a.fetchedAt ?? ''));
}

const DAY = 86_400_000;

export const fullDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export const dayName = (iso: string, now = Date.now()): string => {
  const at = new Date(iso);
  const day = (d: Date) => d.toLocaleDateString('en-GB', { timeZone: 'Europe/London' });
  if (day(at) === day(new Date(now))) return 'Today';
  if (day(at) === day(new Date(now - DAY))) return 'Yesterday';
  const near = Math.abs(now - at.getTime()) < 6 * DAY;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    ...(near ? { weekday: 'long' } : { day: 'numeric', month: 'long', ...(at.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) }),
  }).format(at);
};

/** "2 hours ago", "Tuesday". */
export function ago(iso: string, now = Date.now()): string {
  const ms = now - new Date(iso).getTime();
  if (ms >= 0 && ms < 60_000) return 'just now';
  if (ms >= 0 && ms < 3_600_000) return `${Math.floor(ms / 60_000)} ${ms < 120_000 ? 'minute' : 'minutes'} ago`;
  if (ms >= 0 && ms < DAY) return `${Math.floor(ms / 3_600_000)} ${ms < 7_200_000 ? 'hour' : 'hours'} ago`;
  return dayName(iso, now);
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} seconds`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  if (s < 2 * 86_400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86_400)} days`;
}

export function byDay(updates: Update[], now = Date.now()): Array<{ day: string; items: Update[] }> {
  const out: Array<{ day: string; items: Update[] }> = [];
  for (const u of updates) {
    const day = dayName(u.at, now);
    if (out.at(-1)?.day === day) out.at(-1)!.items.push(u);
    else out.push({ day, items: [u] });
  }
  return out;
}

/** Findings that carry a date, oldest first. Epoch zero is an undated finding wearing a date. */
export const dated = (findings: Finding[]) =>
  findings
    .filter((f) => kept(f) && f.eventDate && !f.eventDate.startsWith('1970-01-01'))
    .sort((a, b) => a.eventDate!.localeCompare(b.eventDate!));

export interface Seen {
  sources: Set<string>;
  updates: Set<string>;
}
export const nothingSeen = (): Seen => ({ sources: new Set(), updates: new Set() });

/**
 * A refresh reads the run again after it has been marked seen, which would take
 * the "new" marks away seconds after they appeared. What was new at any point of
 * this visit stays marked.
 */
export function keepNew(run: RunView, seen: Seen): RunView {
  for (const s of run.sources) if (s.isNew) seen.sources.add(s.id);
  for (const u of run.updates) if (u.isNew) seen.updates.add(u.id);
  const sources = run.sources.map((s) => ({ ...s, isNew: seen.sources.has(s.id) }));
  const updates = run.updates.map((u) => ({ ...u, isNew: seen.updates.has(u.id) }));
  return {
    ...run,
    sources,
    updates,
    counts: { ...run.counts, newSources: sources.filter((s) => s.isNew).length, updates: updates.filter((u) => u.isNew).length },
  };
}

/** How often to read the run again, or null when nothing will change. Quick runs stream instead. */
export function pollMs(run: Pick<RunView, 'engine' | 'live' | 'status'>): number | null {
  if (run.engine !== 'steps' || !run.live) return null;
  return run.status === 'working' || run.status === 'draft' ? 5_000 : 15_000;
}

/** A quick run that is still going, so its stream is worth holding open. */
export const streams = (run: Pick<RunView, 'engine' | 'status'>) => run.engine === 'classic' && (run.status === 'working' || run.status === 'draft');

const ADDRESS = /^(https?:\/\/|www\.)[^\s]+\.[^\s]+$|^\/drive\?file=[^\s]+$/i;

/** What was typed in the box: addresses to read, files in Drive, or a question. */
export function readInput(text: string): { urls: string[]; driveFileIds: string[]; question: string } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length || !words.every((w) => ADDRESS.test(w))) return { urls: [], driveFileIds: [], question: text.trim() };
  const urls: string[] = [];
  const driveFileIds: string[] = [];
  for (const w of words) {
    const file = /(?:^|\/)drive\?file=([^&\s#]+)/i.exec(w)?.[1];
    if (file) driveFileIds.push(decodeURIComponent(file));
    else urls.push(w.startsWith('www.') ? `https://${w}` : w);
  }
  return { urls, driveFileIds, question: '' };
}

/** Where the kept words sit in a page's text, as runs of plain and marked. */
export function markQuotes(text: string, quotes: Array<{ quote: string; start: number | null }>): Array<{ text: string; mark: boolean }> {
  const spans = quotes
    .map((q) => {
      const at = q.start !== null && text.startsWith(q.quote, q.start) ? q.start : text.indexOf(q.quote);
      return at < 0 || !q.quote ? null : [at, at + q.quote.length];
    })
    .filter((s): s is number[] => !!s)
    .sort((a, b) => a[0] - b[0]);
  const out: Array<{ text: string; mark: boolean }> = [];
  let done = 0;
  for (const [from, to] of spans) {
    if (to <= done) continue;
    const start = Math.max(from, done);
    if (start > done) out.push({ text: text.slice(done, start), mark: false });
    out.push({ text: text.slice(start, to), mark: true });
    done = to;
  }
  if (done < text.length) out.push({ text: text.slice(done), mark: false });
  return out;
}
