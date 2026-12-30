/**
 * GET: the research board and the library. POST: start a run.
 *
 * Every route under here reads through what the pages read through, or hands
 * the request to the page's own handler (`asWeb`), so a member's phone gets what
 * a member's browser gets. Shapes: `$lib/research/phone-wire`, with examples in
 * `$lib/research/native-fixtures`.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { areaAccess } from '$lib/server/area-scope';
import { depthPreset } from '$lib/deepdive/depth';
import { GROUNDING_OPTIONS } from '$lib/deepdive/grounding';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { depthTimings } from '$lib/deepdive/timings';
import { timeWords } from '$lib/research/words/board';
import { boardView, cursorOf, runCards } from '$lib/research/view.server';
import { asWeb, bodyOf } from '$lib/research/phone.server';
import { boardWire, KINDS_FOR_PHONE, runRow, waysFor } from '$lib/research/phone-wire';
import { POST as startWeb } from '$lib/research/handlers/runs.server';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const access = await areaAccess(event, 'research');
  const reader = { owner: access.level === 'owner' };
  const param = (name: string) => event.url.searchParams.get(name)?.trim() || undefined;
  const limit = clampLimit(event.url.searchParams.get('limit'), 20, 50);
  const asked = { q: param('q'), status: param('status'), kind: param('kind'), cursor: param('cursor') };
  const runs = await runCards({ access, limit, ...asked });
  const library = { runs: runs.map((c) => runRow(c, reader)), nextCursor: runs.length === limit ? cursorOf(runs[runs.length - 1]) : null };
  // A search or a later page is the list alone.
  if (Object.values(asked).some(Boolean)) return library;

  const [board, timings] = await Promise.all([boardView(access), depthTimings()]);
  const takes = (way: string) => {
    if (way === 'standing') return 'Until the date you give, or until you stop it';
    if (way === 'once') return timeWords(timings.investigation, null);
    return timeWords(timings[way], depthPreset(way as 'instant' | 'scan' | 'brief').budgetMs);
  };
  return {
    owner: reader.owner,
    can: { add: reader.owner, watch: reader.owner, make: reader.owner, draft: reader.owner },
    ways: waysFor(reader, takes),
    kinds: KINDS_FOR_PHONE,
    grounding: GROUNDING_OPTIONS.map((g) => ({ id: g.mode, label: g.label })),
    ...boardWire(board, reader),
    ...library,
  };
});

const SHORT = ['instant', 'scan', 'brief'];
const LONG = ['once', 'standing'];

export const POST: RequestHandler = withNativeAccess('research', async (event) => {
  const body = await bodyOf(event.request);
  const way = typeof body.way === 'string' ? body.way : 'brief';
  if (!SHORT.includes(way) && !LONG.includes(way)) return json({ error: 'Choose how to find out.' }, { status: 400 });
  const access = await areaAccess(event, 'research');
  const from = typeof body.fromRunId === 'string' ? body.fromRunId : undefined;
  if (from) await requireResearchSession(event, from, 'read');

  const shared = { topic: body.question, goals: body.goals, kind: body.kind, links: body.links, scope: body.scope, parentSessionId: from };
  const response = await asWeb(
    startWeb,
    event,
    LONG.includes(way)
      ? { ...shared, depth: 'investigation', mode: way, driveFileIds: body.driveFileIds, cadenceHours: body.everyHours, endsAt: body.until }
      : { ...shared, depth: way, grounding: body.grounding },
  );
  if (!response.ok) return response;
  const { id } = (await response.json()) as { id: string };
  const [card] = await runCards({ access, ids: [id] });
  return json({ id, run: card ? runRow(card, { owner: access.level === 'owner' }) : null }, { status: 201 });
});
