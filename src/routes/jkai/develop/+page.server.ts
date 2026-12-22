import { db } from '$lib/db';
import { jkaiBuildDeliveries, jkaiIterations } from '$lib/db/schema';
import { desc, sql } from 'drizzle-orm';
import { getBuildList } from '$lib/jkai/queries';
import { laneStats } from '$lib/builds/lane-stats';
import { isCommissioned } from '$lib/jkai/development';
import { developRow, type DaydreamBuilds } from '$lib/builds/develop-rows';
import { backlogSlug } from '$lib/daydream/outcomes';
import { errMsg } from '$lib/daydream/types';
import { isOwnerRequest } from '$lib/server/owner';
import { memberArchiveRow, memberDeliveryState } from '$lib/member-view';
import type { PageServerLoad } from './$types';

/**
 * What daydream has had built. Owner only: every line names a note. A shipped
 * item opens its workspace where it was built here, and the backlog otherwise.
 */
async function daydreamBuilds(workspaces: ReadonlyMap<string, string>): Promise<DaydreamBuilds | null> {
  try {
    const [{ loadOutcomes }, { listBacklog }] = await Promise.all([import('$lib/daydream/outcomes.server'), import('$lib/selfimprove/backlog')]);
    const [{ list }, backlog] = await Promise.all([loadOutcomes(), listBacklog()]);
    const status = new Map(backlog.map((i) => [i.slug, i.status]));
    const asked = list.flatMap((o) => { const slug = backlogSlug(o.href); return slug && o.state !== 'undone' ? [{ o, slug }] : []; });
    return {
      built: asked
        .filter(({ o }) => o.kind === 'Build shipped')
        .map(({ o, slug }) => { const id = workspaces.get(slug); return id ? { ...o, href: `/jkai/develop/${id}` } : o; }),
      open: new Set(asked.filter(({ slug }) => status.get(slug) === 'open').map(({ slug }) => slug)).size,
    };
  } catch (err) {
    console.error('[develop] daydream builds not read:', errMsg(err));
    return null;
  }
}

/**
 * The features, and the archive: every build that is NOT a development feature.
 *
 * The archive needs a join the client cannot cheaply do: real iteration counts. `jkai_builds.iterations_completed` is a read-modify-write
 * over a row read at the top of an iteration, so concurrent iterations
 * discarded each other's increments and it disagrees with the row count on 33
 * of the first 83 builds. The lane table is the only honest measurement of the
 * builder and it must not be built on that column.
 *
 * The features are rendered here too, as rows and not as whole delivery states
 * (a state can carry a 20,000 character patch). `/api/jkai/development` still
 * serves the full list, for the release smoke and other callers.
 */
export const load: PageServerLoad = async (event) => {
  // Named, so the page can ask for this alone while something is being built.
  event.depends('jkai:develop');
  const [all, counts, deliveries] = await Promise.all([
    getBuildList(),
    db
      .select({ buildId: jkaiIterations.buildId, n: sql<number>`count(*)::int` })
      .from(jkaiIterations)
      .groupBy(jkaiIterations.buildId),
    db
      .select({ buildId: jkaiBuildDeliveries.buildId, state: jkaiBuildDeliveries.state, updatedAt: jkaiBuildDeliveries.updatedAt })
      .from(jkaiBuildDeliveries)
      .orderBy(desc(jkaiBuildDeliveries.updatedAt)),
  ]);
  const byBuild = new Map(counts.map((c) => [c.buildId, c.n]));
  // A COMMISSIONED delivery is a development feature and belongs to the
  // features list. A delivery row on its own is not enough: `pi-runner`
  // creates one for any build that asks the owner a question, and a forge or
  // studio build that did so would otherwise vanish from the archive along with
  // the only Promote, Unpublish and Delete controls it has.
  const isFeature = new Set(deliveries.filter((d) => isCommissioned(d.state)).map((d) => d.buildId));
  const builds = all.filter((b) => !isFeature.has(b.id));

  const lanes = laneStats(
    builds.map((b) => ({
      origin: b.origin,
      gitTargetConfig: b.gitTargetConfig,
      status: b.status,
      outcome: b.outcome,
      planStatus: b.planStatus,
      iterationCount: byBuild.get(b.id) ?? 0,
      publishedSlug: b.publishedSlug,
    })),
  );

  const archive = builds.map((b) => ({ ...b, iterationCount: byBuild.get(b.id) ?? 0 }));
  // jkai · develop, read-only for a member: the archive's shape, never its
  // prompts, config or cost ($lib/member-view). The lane table is counts.
  const member = !(await isOwnerRequest(event));

  const byId = new Map(all.map((b) => [b.id, b]));
  const features = deliveries.flatMap((d) => {
    const b = byId.get(d.buildId);
    if (!b || !isFeature.has(d.buildId)) return [];
    const state = member ? memberDeliveryState(d.state) : d.state;
    return [developRow({ buildId: b.id, title: b.title, status: b.status, outcome: b.outcome, updatedAt: d.updatedAt, state })];
  });
  if (member) return { features, archive: archive.map(memberArchiveRow), lanes, member, daydream: null };

  const workspaces = new Map<string, string>();
  for (const f of features) {
    const slug = (byId.get(f.buildId)?.gitTargetConfig as { backlogSlug?: unknown } | null)?.backlogSlug;
    if (typeof slug === 'string' && !workspaces.has(slug)) workspaces.set(slug, f.buildId);
  }
  // Not awaited: it reads every note's follow-ups, and the page is useful without it.
  return { features, archive, lanes, member, daydream: daydreamBuilds(workspaces) };
};
