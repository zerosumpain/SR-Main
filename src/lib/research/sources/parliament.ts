/** UK Parliament: Hansard debates, bills and committee publications, taken in turn. */
import type { Candidate } from '../types';
import type { SourceAdapter, SourceSearchOptions } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, isoDate, plain, tidy } from './text';

const LICENCE = 'Open Parliament Licence v3.0';

interface Debate { Title?: string; House?: string; SittingDate?: string; DebateSection?: string; DebateSectionExtId?: string }
interface Bill { billId?: number; shortTitle?: string; lastUpdate?: string; currentStage?: { description?: string; house?: string } | null }
interface Publication { id?: number; description?: string; publicationStartDate?: string; committee?: { name?: string }; type?: { name?: string } }

export function parseDebates(body: { Results?: Debate[] }): Candidate[] {
  if (!Array.isArray(body?.Results)) throw unreadable('Hansard');
  return body.Results.flatMap((d) => {
    const date = d.SittingDate?.slice(0, 10);
    if (!d.DebateSectionExtId || !d.House || !date || !d.Title) return [];
    const slug = d.Title.replace(/[^A-Za-z0-9]/g, '') || 'debate';
    return [{
      url: `https://hansard.parliament.uk/${d.House.toLowerCase()}/${date}/debates/${d.DebateSectionExtId}/${slug}`,
      title: `${plain(d.Title, 300)} (${d.House} debate, ${date})`,
      publisher: 'Hansard',
      publishedAt: isoDate(date),
      summary: plain(d.DebateSection),
      licence: LICENCE,
    }];
  });
}

export function parseBills(body: { items?: Bill[] }): Candidate[] {
  if (!Array.isArray(body?.items)) throw unreadable('UK Parliament bills');
  return body.items.flatMap((b) =>
    b.billId && b.shortTitle
      ? [{
          url: `https://bills.parliament.uk/bills/${b.billId}`,
          title: plain(b.shortTitle, 300) ?? '',
          publisher: 'UK Parliament',
          publishedAt: isoDate(b.lastUpdate),
          summary: b.currentStage?.description ? `Latest stage: ${b.currentStage.description}, ${b.currentStage.house ?? 'Parliament'}.` : undefined,
          licence: LICENCE,
        }]
      : [],
  );
}

export function parseCommittees(body: { items?: Publication[] }): Candidate[] {
  if (!Array.isArray(body?.items)) throw unreadable('Committee publications');
  return body.items.flatMap((p) =>
    p.id && p.description
      ? [{
          url: `https://committees.parliament.uk/publications/${p.id}/default/`,
          title: plain(p.description, 300) ?? '',
          publisher: plain(p.committee?.name, 120) ?? 'UK Parliament',
          publishedAt: isoDate(p.publicationStartDate),
          summary: plain(p.type?.name),
          licence: LICENCE,
        }]
      : [],
  );
}

const enc = encodeURIComponent;

export const parliament: SourceAdapter = {
  id: 'parliament',
  label: 'Parliament',
  paid: false,
  minGapMs: 500,
  async search(q, o: SourceSearchOptions) {
    const n = clamp(o.limit);
    const get = <T>(url: string, label: string) => fetchJson<T>(url, { label, minGapMs: this.minGapMs, signal: o.signal });
    const parts = await Promise.allSettled([
      get<{ Results?: Debate[] }>(`https://hansard-api.parliament.uk/search/debates.json?queryParameters.searchTerm=${enc(q)}&queryParameters.take=${n}`, 'Hansard').then(parseDebates),
      get<{ items?: Bill[] }>(`https://bills-api.parliament.uk/api/v1/Bills?SearchTerm=${enc(q)}&Take=${n}`, 'UK Parliament bills').then(parseBills),
      get<{ items?: Publication[] }>(`https://committees-api.parliament.uk/api/Publications?SearchTerm=${enc(q)}&Take=${n}`, 'Committee publications').then(parseCommittees),
    ]);
    o.signal?.throwIfAborted();
    const lists = parts.flatMap((p) => (p.status === 'fulfilled' ? [p.value] : []));
    // One of the three failing is not Parliament failing; all of them is.
    if (!lists.length) throw (parts[0] as PromiseRejectedResult).reason;
    const mixed: Candidate[] = [];
    for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) mixed.push(l[i]);
    return tidy(mixed, o);
  },
};
