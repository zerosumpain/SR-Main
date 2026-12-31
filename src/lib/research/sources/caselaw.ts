/** Find Case Law (The National Archives), as Atom. */
import type { SourceAdapter } from './adapter';
import { fetchText } from './http';
import { clamp, isoDate, plain, tidy, webUrl } from './text';
import { readEntries } from './xml';

const LABEL = 'Find Case Law';

export async function parseCaselaw(xml: string, o: { limit: number; since?: Date }) {
  const found = await readEntries(xml, LABEL, (e) => {
    const cite = e.all('tna:identifier').find((i) => i.getAttribute('type') === 'ukncn')?.textContent?.trim();
    const title = plain(e.text('title'), 300);
    return {
      url: webUrl(e.link) ?? '',
      title: title ? (cite ? `${title} ${cite}` : title) : '',
      // The feed's author is the court that gave the judgment.
      publisher: plain(e.text('name'), 120) ?? LABEL,
      publishedAt: isoDate(e.text('published')),
      licence: 'Open Justice Licence',
    };
  });
  return tidy(found, o);
}

export const caselaw: SourceAdapter = {
  id: 'caselaw',
  label: 'Case law',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const p = new URLSearchParams({ query: q, per_page: String(clamp(o.limit)), order: 'relevance' });
    const xml = await fetchText(`https://caselaw.nationalarchives.gov.uk/atom.xml?${p}`, { label: LABEL, minGapMs: this.minGapMs, signal: o.signal });
    return parseCaselaw(xml, o);
  },
};
