// src/lib/daydream/think/capability-lines.ts
//
// What the site can already do, as the think prompt carries it. PURE.
//
// Before this, the loop was never told. In October it proposed "build a
// trip-confirmation finder" five times in a fortnight while /trips did exactly
// that. The manifest (`$lib/capabilities`) is the one list of what exists.

import { CAPABILITIES } from '$lib/capabilities/manifest';

/** Pages a solution may open: every live or preview row's pages. */
export function sitePages(): Set<string> {
  const out = new Set<string>();
  for (const c of CAPABILITIES) if (c.status !== 'planned') for (const p of c.pages) out.add(p);
  // Daydream's own rooms, which the manifest does not list one by one.
  for (const p of ['/jkai/daydreams', '/jkai/daydreams/mail', '/jkai/daydreams/watches', '/jkai/daydreams/site', '/jkai/daydreams/impact']) out.add(p);
  return out;
}

/** "Trips — /trips: Plan a trip …" for each live or preview row with a page. */
export function capabilityLines(limit = 60): string[] {
  return CAPABILITIES.filter((c) => c.status !== 'planned' && c.pages.length)
    .slice(0, limit)
    .map((c) => `  - ${c.title} — ${c.pages[0]}${c.status === 'preview' ? ' (preview)' : ''}: ${c.blurb.replace(/\s+/g, ' ').slice(0, 70)}`);
}

/** The prompt block. */
export function siteBlock(): string[] {
  return ['WHAT THE SITE ALREADY DOES — point him at its page with an "open" solution:', ...capabilityLines()];
}
