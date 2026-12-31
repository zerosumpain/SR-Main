/**
 * RSS and Atom, read for metadata only. A DOCTYPE is refused outright (entity
 * expansion), the same rule as `$lib/news/feed`.
 */
import { loadJsdom } from '$lib/server/jsdom';
import { unreadable } from './http';

export interface FeedEntry {
  /** The first element of that name, trimmed; '' when there is none. */
  text(name: string): string;
  all(name: string): Element[];
  /** The page to read: Atom's alternate link, or RSS's link text. */
  link: string;
}

export async function readEntries<T>(xml: string, label: string, map: (entry: FeedEntry) => T): Promise<T[]> {
  if (/<!DOCTYPE/i.test(xml)) throw unreadable(label);
  const { JSDOM } = await loadJsdom();
  let dom: InstanceType<typeof JSDOM>;
  try {
    dom = new JSDOM(xml, { contentType: 'text/xml' });
  } catch {
    throw unreadable(label);
  }
  try {
    const doc = dom.window.document;
    const root = doc.documentElement.tagName.toLowerCase();
    if (root !== 'feed' && root !== 'rss') throw unreadable(label);
    const items = Array.from(doc.getElementsByTagName(root === 'feed' ? 'entry' : 'item'));
    return items.map((item) => {
      const all = (name: string) => Array.from(item.getElementsByTagName(name));
      const text = (name: string) => all(name)[0]?.textContent?.trim() ?? '';
      const links = all('link');
      // Atom: `rel="alternate"` or no rel is the page itself; other rels are the XML, the PDF and so on.
      const page = links.find((l) => l.getAttribute('rel') === 'alternate' && !l.getAttribute('type'))
        ?? links.find((l) => !l.getAttribute('rel'))
        ?? links.find((l) => l.getAttribute('rel') === 'alternate');
      return map({ text, all, link: page?.getAttribute('href') ?? text('link') });
    });
  } finally {
    dom.window.close();
  }
}
