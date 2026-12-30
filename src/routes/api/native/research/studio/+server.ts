/** Studio: the reader's findings to pick from (?run= &q= &standing= &kind= &offset=), their runs and their drafts. */
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { areaAccess } from '$lib/server/area-scope';
import { DRAFT_FORMS, LENGTHS } from '$lib/components/research/studio/words';
import { cardOf, listArtefacts } from '$lib/research/make.server';
import { gather, runChoices } from '$lib/research/studio.server';
import { offsetOf } from '$lib/research/phone.server';
import { pageOf, thingWire } from '$lib/research/phone-wire';
import { standingLabel } from '$lib/components/research/run/logic';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const access = await areaAccess(event, 'research');
  const q = event.url.searchParams;
  const reader = { owner: access.level === 'owner', canWrite: true };
  const [found, runs, drafts] = await Promise.all([
    gather({
      principalId: access.own,
      runIds: q.getAll('run'),
      kind: q.get('kind') ?? undefined,
      standing: q.get('standing') ?? undefined,
      text: q.get('q') ?? undefined,
      limit: 300,
    }),
    runChoices(access.own),
    listArtefacts({ principalId: access.own, kind: 'draft' }),
  ]);
  const findings = found.map((f) => ({
    id: f.id, text: f.content, standing: f.standing, standingLabel: standingLabel(f.standing), date: f.date,
    runId: f.sessionId, runTopic: f.topic, number: f.number, source: f.source,
  }));
  return {
    canDraft: reader.owner,
    forms: DRAFT_FORMS,
    lengths: LENGTHS,
    runs: runs.filter((r) => r.findings > 0),
    findings: pageOf(findings, offsetOf(event.url), clampLimit(q.get('limit'), 40, 100)),
    drafts: drafts.map((a) => thingWire(cardOf(a), reader)),
  };
});
