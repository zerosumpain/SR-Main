import type { PageServerLoad } from './$types';
import { areaAccess } from '$lib/server/area-scope';
import { cardOf, listArtefacts } from '$lib/research/make.server';
import { runChoices } from '$lib/research/studio.server';

export const load: PageServerLoad = async (event) => {
  const access = await areaAccess(event, 'research');
  const [rows, runs] = await Promise.all([listArtefacts({ principalId: access.own, kind: 'draft' }), runChoices(access.own)]);
  const known = new Set(runs.map((r) => r.id));
  return {
    owner: access.level === 'owner',
    drafts: rows.map(cardOf),
    runs: runs.filter((r) => r.findings > 0),
    picked: event.url.searchParams.getAll('run').filter((id) => known.has(id)),
  };
};
