/** Openverse: openly licensed images from many collections. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, plain, tidy, webUrl } from './text';

interface Image { title?: string; foreign_landing_url?: string; creator?: string; license?: string; license_version?: string; attribution?: string; source?: string }

function licence(i: Image): string | undefined {
  if (!i.license) return undefined;
  if (i.license === 'pdm') return 'Public domain';
  const name = i.license === 'cc0' ? 'CC0' : `CC ${i.license.toUpperCase()}`;
  return i.license_version ? `${name} ${i.license_version}` : name;
}

export function parseOpenverse(body: { results?: Image[] }, o: { limit: number }) {
  if (!Array.isArray(body?.results)) throw unreadable('Openverse');
  return tidy(
    body.results.map((i) => ({
      url: webUrl(i.foreign_landing_url) ?? '',
      title: plain(i.title, 300) ?? 'Untitled image',
      publisher: plain(i.source, 60),
      author: plain(i.creator, 160),
      kind: 'file' as const,
      summary: plain(i.attribution, 500),
      licence: licence(i),
    })),
    { limit: o.limit },
  );
}

export const openverse: SourceAdapter = {
  id: 'openverse',
  label: 'Images (Openverse)',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    // Anonymous requests may ask for 20 at most.
    const p = new URLSearchParams({ q: q.slice(0, 200), page_size: String(clamp(o.limit)) });
    return parseOpenverse(await fetchJson(`https://api.openverse.org/v1/images/?${p}`, { label: 'Openverse', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
