/**
 * One run. GET is compact, and with `?since=<version>` answers `changed: false`
 * from one small query when nothing has happened. Opening it does not mark it
 * seen: the phone says so with `seen`. PATCH and DELETE are the page's own.
 */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { canWrite } from '$lib/server/area-scope';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { runView } from '$lib/research/view.server';
import { asWeb, reshape, runVersion } from '$lib/research/phone.server';
import { runWire } from '$lib/research/phone-wire';
import { DELETE as removeWeb, PATCH as changeWeb } from '$lib/research/handlers/run.server';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  // Read before the run is, so a change that lands between is seen next time.
  const version = await runVersion(session.id, `${access.level}:${access.own}`);
  if (event.url.searchParams.get('since') === version) return { changed: false, version };
  const view = await runView(session.id, { access });
  const run = runWire(view, { owner: access.level === 'owner', canWrite: canWrite(session.principalId, access), ownRun: session.principalId === access.own });
  return { changed: true, version, run };
});

export const PATCH: RequestHandler = withNativeAccess('research', async (event) =>
  reshape(await asWeb(changeWeb, event), (r: { topic: string; cadenceHours: number | null; endsAt: string | null }) => ({
    ok: true,
    topic: r.topic,
    everyHours: r.cadenceHours,
    endsAt: r.endsAt,
  })),
);

export const DELETE: RequestHandler = withNativeAccess('research', (event) => asWeb(removeWeb, event));
