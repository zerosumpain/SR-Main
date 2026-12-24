import { SOURCE_FOOTPRINT } from 'virtual:sr-source-footprint';
import { getReleaseShowcase } from '$lib/releases/public';
import { YARD_WEEKS, getReleaseConsole, parseConsoleFilters, weeklyCadence } from '$lib/releases/console';
import { isOwnerRequest } from '$lib/server/owner';
import { ideasByPull } from '$lib/releases/desk';
import { loadQueue } from '$lib/site-review/queue.server';
import { getReleaseSessions } from '$lib/releases/sessions.server';
import { withPrivateFootprint } from '$lib/releases/private-footprint.server';
import { loadArchivedRepositories } from '$lib/releases/repository-archive.server';
import { isPublicPath } from '$lib/auth';
import { reachablePages } from '$lib/access/catalogue';
import { viewerOf } from '$lib/server/viewer';
import type { SourceSize } from '$lib/components/releases/hub/types';
import type { PageServerLoad } from './$types';

/** How much code there is, as four numbers: the breakdown is /releases/repositories. */
const sizeOf = (f: { categories: Record<'code' | 'documentation' | 'tests', { lines: number }> }, repositories: number): SourceSize => ({
  code: f.categories.code.lines,
  documentation: f.categories.documentation.lines,
  tests: f.categories.tests.lines,
  repositories,
});

/**
 * The release record — one URL, two audiences.
 *
 * Signed out it is the public showcase: release-level counts, the cadence
 * chart, and only the capabilities `$lib/releases/public-filter` clears for
 * anonymous readers. Signed in it is the whole console that used to live at
 * /admin/ops/releases — every release, its commits and files, the summariser
 * queue and the regenerate controls. What the work cost and where the code
 * lives are the owner's too, on pages of their own (/releases/cost and
 * /releases/repositories), so reading the log does not mean loading them.
 *
 * The split is enforced HERE, in the payload, exactly the way /health does it
 * (see that loader's note). An anonymous visitor is never sent the owner data
 * and then shown a narrower view of it: `{#if owner}` in a template still ships
 * the bytes to the browser, and the bytes are the disclosure. Raw commit prose
 * is precisely what put a personal phone number on the public internet on
 * 2026-07-29 — see $lib/releases/public-filter.
 *
 * Both branches are awaited and server-rendered: the point of the public half
 * is to be readable and indexable, so nothing on it may depend on client JS.
 */
export const load: PageServerLoad = async (event) => {
  const filters = parseConsoleFilters(event.url);
  const today = new Date().toISOString().slice(0, 10);

  if (await isOwnerRequest(event)) {
    const console_ = await getReleaseConsole(filters);
    // Sessions for the releases on THIS page, joined on PR number. The owner
    // log groups them with those releases, so there is only one pager.
    //
    // Fetched inside the owner branch, never outside it. The public payload must
    // not carry session prose, prompts or per-stage costs at all — shipping the
    // bytes and hiding them behind {#if owner} is the disclosure this page's
    // whole design exists to prevent.
    const [sessions, archived, ideas] = await Promise.all([
      getReleaseSessions(console_.items.map((i) => i.id)),
      loadArchivedRepositories(),
      // The log is still the log without them.
      loadQueue({ live: true }).then(ideasByPull, (err) => {
        console.error('[releases] ideas not read:', err instanceof Error ? err.message : err);
        return {};
      }),
    ]);
    const source = withPrivateFootprint(SOURCE_FOOTPRINT, undefined, undefined, archived);
    return {
      source: sizeOf(source, source.repositories.length),
      mode: 'owner' as const,
      ...console_,
      sessions,
      ideas,
      today,
      now: new Date().toISOString(),
      sampleData: process.env.SHIPPED_PREVIEW_SAMPLE_DATA === '1',
    };
  }

  const data = await getReleaseShowcase();

  // The public list stays COMPLETE — no paging. It is an archive meant to be
  // read straight through and indexed, and 300-odd short entries is one cheap
  // document; `page` is an owner-console concern, where a page carries 25
  // releases' worth of commits and files.
  const needle = filters.q.toLowerCase();
  const matching = data.items.filter((i) => {
    if (filters.kind !== 'all' && i.kind !== filters.kind) return false;
    if (!needle) return true;
    return (
      i.title.toLowerCase().includes(needle) ||
      i.summary.toLowerCase().includes(needle) ||
      i.version.toLowerCase().includes(needle) ||
      i.surfaces.some((s) => s.toLowerCase().includes(needle))
    );
  });
  const items = matching.filter((i) => {
    const day = i.deployedAt.slice(0, 10);
    return (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to);
  });

  // The weekly drawing keeps every week whatever dates are picked: it is what
  // they are picked from. Counted from the safe items only, like the list.
  const kindsByDay = new Map<string, Record<string, number>>();
  for (const i of matching) {
    const day = i.deployedAt.slice(0, 10);
    const kinds = kindsByDay.get(day) ?? {};
    kinds[i.kind] = (kinds[i.kind] ?? 0) + 1;
    kindsByDay.set(day, kinds);
  }

  // Two different questions, so two different lists. The MIX describes what is
  // on the page, and narrows as you filter. The OPTIONS come from the whole
  // safe corpus, because deriving them from the filtered set would shrink the
  // picker to the choice you already made and trap you there — and they are the
  // corpus's kinds rather than all six, so the picker never offers `infra`,
  // whose items the public filter removes in their entirety.
  const mix = new Map<string, number>();
  for (const i of items) mix.set(i.kind, (mix.get(i.kind) ?? 0) + 1);

  // A surface is a link only where this reader can go: a public page, or one a
  // member's grants open. Route patterns and owner pages print as text.
  const viewer = await viewerOf(event).catch(() => null);
  const reach = viewer?.kind === 'member' ? reachablePages(viewer.grants) : [];
  const linkable = [...new Set(items.flatMap((i) => i.surfaces))].filter(
    (s) => s.startsWith('/') && !s.includes('[') && (isPublicPath(s) || reach.includes(s)),
  );

  return {
    mode: 'public' as const,
    // External service repositories are private: this is SR-Main's own source,
    // and their names and sizes never reach the anonymous payload.
    source: sizeOf({ categories: SOURCE_FOOTPRINT.repositories[0] }, 1),
    today,
    totals: data.totals,
    now: new Date().toISOString(),
    cadence: weeklyCadence(data.cadence.map((day) => ({ ...day, kinds: kindsByDay.get(day.date) ?? {} })), YARD_WEEKS),
    // The newest thing this page may describe, not the newest deploy.
    latest: data.items[0]
      ? { title: data.items[0].title, version: data.items[0].version, deployedAt: data.items[0].deployedAt, repo: null }
      : null,
    kindMix: [...mix.entries()]
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count),
    kindOptions: data.kindMix.map((k) => String(k.kind)),
    items,
    linkable,
    filters: { kind: filters.kind, q: filters.q, from: filters.from, to: filters.to },
  };
};
