/** data.gov.uk's dataset catalogue (CKAN). */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, isoDate, plain, tidy } from './text';

interface Dataset { id?: string; name?: string; title?: string; notes?: string; metadata_modified?: string; license_title?: string | null; organization?: { title?: string } | null }

export function parseDataGovUk(body: { success?: boolean; result?: { results?: Dataset[] } }, o: { limit: number; since?: Date }) {
  const rows = body?.result?.results;
  if (body?.success !== true || !Array.isArray(rows)) throw unreadable('data.gov.uk');
  return tidy(
    rows.map((d) =>
      d.id && d.name
        ? {
            url: `https://www.data.gov.uk/dataset/${encodeURIComponent(d.id)}/${encodeURIComponent(d.name)}`,
            title: plain(d.title, 300) ?? '',
            publisher: plain(d.organization?.title, 120) ?? 'data.gov.uk',
            // CKAN stamps have no zone; they are UTC.
            publishedAt: isoDate(d.metadata_modified ? `${d.metadata_modified}Z` : undefined),
            kind: 'data' as const,
            summary: plain(d.notes),
            licence: plain(d.license_title, 120),
          }
        : null,
    ),
    o,
  );
}

export const datagovuk: SourceAdapter = {
  id: 'datagovuk',
  label: 'data.gov.uk datasets',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const p = new URLSearchParams({ q, rows: String(clamp(o.limit)) });
    return parseDataGovUk(await fetchJson(`https://ckan.publishing.service.gov.uk/api/action/package_search?${p}`, { label: 'data.gov.uk', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
