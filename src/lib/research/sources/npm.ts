/** The npm package registry's search. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, isoDate, plain, tidy } from './text';

interface Hit { updated?: string; package?: { name?: string; description?: string; date?: string; license?: string; version?: string; publisher?: { username?: string } } }

export function parseNpm(body: { objects?: Hit[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.objects)) throw unreadable('npm');
  return tidy(
    body.objects.map(({ package: p }) =>
      p?.name
        ? {
            url: `https://www.npmjs.com/package/${p.name}`,
            title: p.version ? `${p.name} ${p.version}` : p.name,
            publisher: 'npm',
            author: plain(p.publisher?.username, 80),
            publishedAt: isoDate(p.date),
            kind: 'repo' as const,
            summary: plain(p.description),
            licence: plain(p.license, 60),
          }
        : null,
    ),
    o,
  );
}

export const npm: SourceAdapter = {
  id: 'npm',
  label: 'npm packages',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    // npm refuses a query over 64 characters.
    const p = new URLSearchParams({ text: q.slice(0, 64), size: String(clamp(o.limit)) });
    return parseNpm(await fetchJson(`https://registry.npmjs.org/-/v1/search?${p}`, { label: 'npm', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
