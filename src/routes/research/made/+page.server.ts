import type { PageServerLoad } from './$types';
import { areaAccess } from '$lib/server/area-scope';
import { cardOf, listArtefacts } from '$lib/research/make.server';
import { runChoices } from '$lib/research/studio.server';

export const load: PageServerLoad = async (event) => {
  const access = await areaAccess(event, 'research');
  const [rows, runs] = await Promise.all([listArtefacts({ principalId: access.own }), runChoices(access.own)]);
  return {
    owner: access.level === 'owner',
    things: rows.map(cardOf),
    runs: runs.map((r) => ({ id: r.id, topic: r.topic })),
  };
};
