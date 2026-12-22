import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { InventionSchema, inventionId } from '$lib/wildmind/owner';
import { readOwner } from '$lib/wildmind/owner.server';

/**
 * GET /api/native/wildmind/invention?id= — one invention explained: the need
 * it answers, how it works, what it is made from, what it changed in figures,
 * how much it was used, what it came from and led to, and the tries before
 * it. Owner only, and owner-only prose (see $lib/wildmind/owner).
 *
 * `{ state: 'offline' }` (200) when the lane is closed or silent, or the
 * valley is too old to have it; 400 `{ error: 'bad-id' }` for no id or one
 * that cannot be an invention's; 404 `{ error: 'no-such-invention' }` when
 * this valley has none by that id (another life's, say).
 */
export const GET: RequestHandler = withDevice(async ({ url }) => {
  const id = inventionId(url.searchParams);
  if (!id) return json({ error: 'bad-id' }, { status: 400 });
  const read = await readOwner('invention', new URLSearchParams({ id }), InventionSchema);
  if (read.state === 'not-found') return json({ error: 'no-such-invention' }, { status: 404 });
  return read;
});
