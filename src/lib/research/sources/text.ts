/** Small tidying shared by the adapters. PURE. */
import type { Candidate } from '../types';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function entities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  });
}

const SUMMARY_CHARS = 1_500;

/** One line of plain text from anything a source sends, or undefined when there is nothing. */
export function plain(value: unknown, max = SUMMARY_CHARS): string | undefined {
  if (typeof value !== 'string') return undefined;
  // Entities first as well as last: some sources escape their own markup.
  const s = entities(entities(value).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  return s || undefined;
}

/** An ISO time, or undefined for anything that is not a date. */
export function isoDate(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function webUrl(value: unknown, base?: string): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const u = new URL(value.trim(), base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export const day = (d: Date) => d.toISOString().slice(0, 10);

/** Clamp what a caller asks for to what a source will take. */
export const clamp = (limit: number, max = 20) => Math.max(1, Math.min(max, Math.floor(limit) || 1));

/**
 * The last word on a result list: a web address and a title, each address once,
 * nothing dated before `since`, no more than asked for.
 */
export function tidy(found: Array<Candidate | null>, o: { limit: number; since?: Date }): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const c of found) {
    if (!c || !c.title || !webUrl(c.url) || seen.has(c.url)) continue;
    if (o.since && c.publishedAt && Date.parse(c.publishedAt) < o.since.getTime()) continue;
    seen.add(c.url);
    // Absent beats present-and-undefined for whoever stores these.
    out.push(Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined && v !== '')) as unknown as Candidate);
    if (out.length >= o.limit) break;
  }
  return out;
}
