/** Wikimedia Commons: images, each with its licence and author. */
import type { SourceAdapter } from './adapter';
import { fetchJson } from './http';
import { clamp, plain, tidy, webUrl } from './text';
import { mediaWikiPages, type MediaWikiBody } from './wikipedia';

interface Meta { value?: string }
interface Page {
  index?: number;
  title?: string;
  imageinfo?: Array<{ descriptionurl?: string; extmetadata?: { LicenseShortName?: Meta; Artist?: Meta; ImageDescription?: Meta } }>;
}

export function parseCommons(body: MediaWikiBody<Page>, o: { limit: number }) {
  return tidy(
    mediaWikiPages(body, 'Wikimedia Commons').map((p) => {
      const info = p.imageinfo?.[0];
      return {
        url: webUrl(info?.descriptionurl) ?? '',
        title: plain(p.title?.replace(/^File:/, ''), 300) ?? '',
        publisher: 'Wikimedia Commons',
        author: plain(info?.extmetadata?.Artist?.value, 160),
        kind: 'file' as const,
        summary: plain(info?.extmetadata?.ImageDescription?.value, 500),
        licence: plain(info?.extmetadata?.LicenseShortName?.value, 60),
      };
    }),
    { limit: o.limit },
  );
}

export const commons: SourceAdapter = {
  id: 'commons',
  label: 'Images (Wikimedia Commons)',
  paid: false,
  minGapMs: 500,
  async search(q, o) {
    const p = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: q, gsrnamespace: '6',
      gsrlimit: String(clamp(o.limit)), prop: 'imageinfo', iiprop: 'url|extmetadata',
    });
    return parseCommons(await fetchJson(`https://commons.wikimedia.org/w/api.php?${p}`, { label: 'Wikimedia Commons', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
