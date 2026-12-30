/** The board's words and the little it works out. No server imports. */
import type { RunCard } from '$lib/research/view.server';
import { recipeFor } from '$lib/research/kinds';
import { CITATION } from '$lib/research/marks';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const london = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o });

/** "2 hours ago", "Tuesday", "12 November", and the year once it is not this one. */
export function whenWords(iso: string, now = Date.now()): string {
  const at = Date.parse(iso);
  const gone = now - at;
  if (gone < MINUTE) return 'just now';
  if (gone < 60 * MINUTE) return `${many(Math.floor(gone / MINUTE), 'minute')} ago`;
  if (gone < DAY) return `${many(Math.floor(gone / (60 * MINUTE)), 'hour')} ago`;
  if (gone < 6 * DAY) return london({ weekday: 'long' }).format(at);
  const year = london({ year: 'numeric' });
  return london({ day: 'numeric', month: 'long', ...(year.format(at) === year.format(now) ? {} : { year: 'numeric' }) }).format(at);
}

export const fullDate = (iso: string): string =>
  london({ day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(Date.parse(iso));

export function spanWords(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 90) return many(s, 'second');
  return many(Math.round(s / 60), 'minute');
}

/** How long a way takes: this site's own finished runs where there are any, else its ceiling. */
export function timeWords(timing: { p50Ms: number | null; n: number } | undefined, budgetMs: number | null): string {
  if (timing?.p50Ms != null && timing.n > 0) return `About ${spanWords(timing.p50Ms)}, measured over ${many(timing.n, 'run')}`;
  return budgetMs != null ? `Under ${spanWords(budgetMs)}` : 'No fixed time';
}

const QUICK_NAMES: Record<string, string> = { instant: 'Quick answer', scan: 'Scan', brief: 'Brief', investigation: 'Investigation' };

/** Which way a run was made, and for the newer ones which type. */
export function wayWords(c: Pick<RunCard, 'engine' | 'mode' | 'depth' | 'kind'>): string {
  if (c.engine !== 'steps') return QUICK_NAMES[c.depth] ?? 'Research';
  return `${c.mode === 'standing' ? 'Keeps looking' : 'Look into it'}, ${recipeFor(c.kind).label.toLowerCase()}`;
}

/** A summary as a line on a tile: no Markdown marks and no citation numbers. */
export const plainWords = (s: string): string =>
  s.replace(CITATION, '').replace(/\s+([.,;:])/g, '$1').replace(/(\*\*|__|\*|`|^#+\s*)/gm, '').trim();

export const lines = (s: string): string[] => s.split('\n').map((x) => x.trim()).filter(Boolean);
/** Sites are also typed with commas between them. */
export const sites = (s: string): string[] => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

/** The first line that is not a web address. The server drops those without saying. */
export function badLink(links: string[]): string | null {
  return (
    links.find((l) => {
      try {
        return !['http:', 'https:'].includes(new URL(l).protocol);
      } catch {
        return true;
      }
    }) ?? null
  );
}

/** A pasted Drive link or path, as the thing to look a file up by. */
export function driveRef(line: string): { id: string } | { path: string } {
  const id = /[?&]file=([^&#\s]+)/.exec(line)?.[1];
  if (id) return { id: decodeURIComponent(id) };
  return { path: line.replace(/^\/?drive\//i, '').replace(/^\/+/, '') };
}

export const VERDICT_WORDS: Record<string, string> = {
  supported: 'Supported',
  disputed: 'Disputed',
  contradicted: 'Contradicted',
  'not-found': 'Not settled',
};

/** A refusal in the server's own words. */
export async function refusal(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  return body?.error ?? body?.message ?? `The server refused this (${res.status}).`;
}
