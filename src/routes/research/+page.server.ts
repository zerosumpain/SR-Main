import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { inArray, and, eq, or } from 'drizzle-orm';
import { db } from '$lib/db';
import { workflowFiles } from '$lib/db/schema';
import { RESEARCH_DEPTHS, depthPreset } from '$lib/deepdive/depth';
import { MEMBER_DEPTHS } from '$lib/deepdive/session-access.server';
import { depthTimings } from '$lib/deepdive/timings';
import { boardView, cursorOf, runCards } from '$lib/research/view.server';
import { driveRef, lines } from '$lib/components/research/board/words';
import { areaAccess } from '$lib/server/area-scope';

const PAGE = 20;

export const load: PageServerLoad = async (event) => {
  const access = await areaAccess(event, 'research');
  const [board, runs, timings] = await Promise.all([boardView(access), runCards({ access, limit: PAGE }), depthTimings()]);
  const owner = access.level === 'owner';

  return {
    owner,
    board,
    library: { runs, nextCursor: runs.length === PAGE ? cursorOf(runs[runs.length - 1]) : null },
    // Only the ways the server will let this reader start.
    tiers: RESEARCH_DEPTHS.filter((d) => owner || MEMBER_DEPTHS.includes(d)).map((d) => {
      const p = depthPreset(d);
      return { depth: d, label: p.label, budgetMs: p.budgetMs, searches: p.searches };
    }),
    timings,
  };
};

export const actions: Actions = {
  /** Turn pasted Drive links and paths into the files they name. */
  files: async (event) => {
    const access = await areaAccess(event, 'research');
    if (access.level !== 'owner') return fail(403, { error: 'Only the owner can add Drive files.' });
    const asked = lines(String((await event.request.formData()).get('files') ?? '')).slice(0, 20);
    if (!asked.length) return { ids: [] as string[] };
    const refs = asked.map((line) => ({ line, ...driveRef(line) }));
    const ids = refs.flatMap((r) => ('id' in r ? [r.id] : []));
    const paths = refs.flatMap((r) => ('path' in r ? [r.path] : []));
    const found = await db
      .select({ id: workflowFiles.id, name: workflowFiles.name })
      .from(workflowFiles)
      .where(
        and(
          eq(workflowFiles.principalId, 'owner'),
          or(ids.length ? inArray(workflowFiles.id, ids) : undefined, paths.length ? inArray(workflowFiles.name, paths) : undefined),
        ),
      );
    const missing = refs.find((r) => !found.some((f) => ('id' in r ? f.id === r.id : f.name === r.path)));
    if (missing) return fail(404, { error: `No Drive file was found for "${missing.line}".` });
    return { ids: found.map((f) => f.id) };
  },
};
