/** Published fact checks, through Google's index of them. Asked only when a key is saved. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { savedKey } from './saved-key.server';
import { clamp, isoDate, plain, tidy, webUrl } from './text';

interface Claim {
  text?: string;
  claimant?: string;
  claimReview?: Array<{ publisher?: { name?: string; site?: string }; url?: string; title?: string; reviewDate?: string; textualRating?: string }>;
}

/** One candidate for each review. The rating is the checker's own words: a lead to read, never our verdict. */
export function parseFactChecks(body: { claims?: Claim[] }, o: { limit: number; since?: Date }) {
  // Nothing found comes back as an empty object, not an empty list.
  if (!body || typeof body !== 'object' || (body.claims !== undefined && !Array.isArray(body.claims))) throw unreadable('Google Fact Check');
  return tidy(
    (body.claims ?? []).flatMap((c) =>
      (c.claimReview ?? []).map((r) => {
        const claim = plain(c.text, 400);
        const rating = plain(r.textualRating, 160);
        const said = plain(c.claimant, 120);
        return {
          url: webUrl(r.url) ?? '',
          title: plain(r.title, 300) ?? claim ?? '',
          publisher: plain(r.publisher?.name, 160) ?? plain(r.publisher?.site, 160),
          publishedAt: isoDate(r.reviewDate),
          kind: 'page' as const,
          summary: [claim && `Claim: ${claim}`, said && `Said by: ${said}`, rating && `Rated: ${rating}`].filter(Boolean).join('. ') || undefined,
        };
      }),
    ),
    o,
  );
}

export const factcheck: SourceAdapter = {
  id: 'factcheck',
  label: 'Published fact checks (Google)',
  paid: false,
  minGapMs: 500,
  available: async () => !!(await savedKey('factcheck')),
  async search(q, o) {
    const key = await savedKey('factcheck');
    if (!key) throw new Error('Published fact checks were not searched because no key is saved for them.');
    const p = new URLSearchParams({ query: q.slice(0, 500), languageCode: 'en', pageSize: String(clamp(o.limit)) });
    // In a header, so the key is never part of an address that might be logged.
    return parseFactChecks(
      await fetchJson(`https://factchecktools.googleapis.com/v1alpha1/claims:search?${p}`, {
        label: 'Google Fact Check', minGapMs: this.minGapMs, signal: o.signal, onlyHost: 'factchecktools.googleapis.com', headers: { 'x-goog-api-key': key },
      }),
      o,
    );
  },
};
