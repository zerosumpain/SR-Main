/** Who may see or change a made thing: decided by its own owner, as runs are. */
import { error, json } from '@sveltejs/kit';
import type { ResearchArtefact } from '$lib/db/schema';
import { areaAccess, canRead, canWrite, type AreaAccess } from '$lib/server/area-scope';
import { getArtefact, MakeError } from '../make.server';

export async function requireArtefact(
  event: { locals: App.Locals },
  id: string,
  intent: 'read' | 'write' = 'read',
): Promise<{ artefact: ResearchArtefact; access: AreaAccess }> {
  const access = await areaAccess(event, 'research');
  const artefact = id ? await getArtefact(id) : null;
  // One that may not be seen looks exactly like one that does not exist.
  if (!artefact || !canRead(artefact.principalId, access)) throw error(404, 'Not found');
  if (intent === 'write' && !canWrite(artefact.principalId, access)) throw error(403, 'Forbidden');
  return { artefact, access };
}

/** Making costs model calls and may spend money, so it is the owner's. */
export async function requireOwner(event: { locals: App.Locals }): Promise<AreaAccess> {
  const access = await areaAccess(event, 'research');
  if (access.level !== 'owner') throw error(403, 'Only the owner can do this.');
  return access;
}

export function refusedMake(err: unknown): Response {
  if (err instanceof MakeError) return json({ error: err.message }, { status: err.status });
  throw err;
}
