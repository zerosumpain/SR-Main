/**
 * The Wayback Machine: earlier copies of one address. The "query" is a URL;
 * anything else finds nothing, since the archive has no text search.
 */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, day, isoDate, tidy, webUrl } from './text';

export function waybackTarget(q: string): string | null {
  const s = q.trim();
  if (!s || /\s/.test(s) || !s.includes('.')) return null;
  return webUrl(/^https?:\/\//i.test(s) ? s : `https://${s}`);
}

/** CDX rows: a header row, then one per capture, oldest first. */
export function parseWayback(rows: unknown, o: { limit: number; since?: Date }) {
  if (!Array.isArray(rows)) throw unreadable('The Wayback Machine');
  const [head, ...captures] = rows as string[][];
  if (!head) return [];
  const at = head.indexOf('timestamp');
  const original = head.indexOf('original');
  if (at < 0 || original < 0) throw unreadable('The Wayback Machine');
  return tidy(
    captures.reverse().map((c) => {
      const t = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(c[at] ?? '');
      if (!t || !c[original]) return null;
      const date = `${t[1]}-${t[2]}-${t[3]}`;
      return {
        url: `https://web.archive.org/web/${c[at]}/${c[original]}`,
        title: `${c[original]} as it was on ${date}`,
        publisher: 'Internet Archive',
        publishedAt: isoDate(`${date}T${t[4]}:${t[5]}:${t[6]}Z`),
      };
    }),
    o,
  );
}

export const wayback: SourceAdapter = {
  id: 'wayback',
  label: 'Earlier copies (Wayback Machine)',
  paid: false,
  minGapMs: 2_000,
  async search(q, o) {
    const target = waybackTarget(q);
    if (!target) return [];
    // `collapse=digest` keeps one capture for each time the page actually differed.
    const p = new URLSearchParams({ url: target, output: 'json', filter: 'statuscode:200', collapse: 'digest', limit: String(-clamp(o.limit)) });
    if (o.since) p.set('from', day(o.since).replaceAll('-', ''));
    return parseWayback(await fetchJson(`https://web.archive.org/cdx/search/cdx?${p}`, { label: 'The Wayback Machine', minGapMs: this.minGapMs, signal: o.signal, timeoutMs: 30_000 }), o);
  },
};
