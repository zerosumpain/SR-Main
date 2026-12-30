/** Give a run pages or Drive files to read. The owner only: it costs the run's allowance and may read his files. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { addLinks, refused } from '$lib/research/runs.server';

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

export const POST: RequestHandler = async (event) => {
  const { access } = await requireResearchSession(event, event.params.id, 'write');
  if (access.level !== 'owner') return json({ error: 'Only the owner can add pages to a run.' }, { status: 403 });
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  try {
    return json({ ok: true, ...(await addLinks(event.params.id, strings(body.urls), strings(body.driveFileIds))) });
  } catch (err) {
    return refused(err);
  }
};
