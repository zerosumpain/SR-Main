/** legislation.gov.uk search, as Atom. */
import type { SourceAdapter } from './adapter';
import { fetchText } from './http';
import { clamp, isoDate, plain, tidy, webUrl } from './text';
import { readEntries } from './xml';

const LABEL = 'legislation.gov.uk';

export async function parseLegislation(xml: string, o: { limit: number; since?: Date }) {
  const found = await readEntries(xml, LABEL, (e) => ({
    url: (webUrl(e.link) ?? '').replace(/^http:/, 'https:'),
    title: plain(e.text('title'), 300) ?? '',
    publisher: LABEL,
    // When it was made; `updated` is only when the site last touched the record.
    publishedAt: isoDate(e.text('published') || e.all('ukm:CreationDate')[0]?.getAttribute('Date')),
    summary: plain(e.text('summary')),
    licence: 'Open Government Licence v3.0',
  }));
  return tidy(found, o);
}

export const legislation: SourceAdapter = {
  id: 'legislation',
  label: 'Legislation',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const p = new URLSearchParams({ text: q, 'results-count': String(clamp(o.limit)) });
    const xml = await fetchText(`https://www.legislation.gov.uk/all/data.feed?${p}`, { label: LABEL, minGapMs: this.minGapMs, signal: o.signal });
    return parseLegislation(xml, o);
  },
};
