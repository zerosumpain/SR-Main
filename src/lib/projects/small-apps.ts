// The one-page apps kept in this repository, one HTML file each in ./apps. A
// new folder under src/routes/projects fails CI, and this is where an app too
// small for its own repository goes instead. Reading is PURE;
// small-apps.server.ts holds the files themselves.

import { isProjectSlug, isStaticProjectKey } from './visibility';

export interface SmallApp {
  slug: string;
  title: string;
  blurb: string;
  html: string;
}

const text = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

/** `./apps/<slug>.html` to what is in it. A name that cannot be an address, or is a hand-built page's, is left out. */
export function readSmallApps(files: Record<string, string>): SmallApp[] {
  return Object.entries(files).flatMap(([path, html]) => {
    const slug = /([^/]+)\.html$/.exec(path)?.[1] ?? '';
    if (!isProjectSlug(slug) || isStaticProjectKey(slug)) return [];
    const description = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(html)?.[1];
    return [{ slug, title: text(/<title>([^<]*)<\/title>/i.exec(html)?.[1]) || slug.replace(/-/g, ' '), blurb: text(description), html }];
  });
}
