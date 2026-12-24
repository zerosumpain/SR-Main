// src/lib/daydream/idea-href.ts
//
// Where an idea's own page is. PURE. It sits here because everything that links
// to one may import daydream, and daydream may import none of them.

export const IDEAS = '/releases/ideas';
export const ideaHref = (slug: string): string => `${IDEAS}/${encodeURIComponent(slug)}`;

/** The idea a link points at, or null for any other address. Links kept on notes from before 24 December 2026 name the old backlog page. */
export function ideaSlug(href: string | null | undefined): string | null {
  const m = /^\/(?:releases\/ideas\/|jkai\/develop\/backlog\?item=)([^/?&#]+)/.exec(href ?? '');
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}
