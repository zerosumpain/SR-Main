import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { PicturesSchema, picturesQuery } from '$lib/wildmind/owner';
import { readOwner } from '$lib/wildmind/owner.server';

/**
 * GET /api/native/wildmind/pictures?ids=a,b,c&size=small|large — stills of
 * inventions, PNG in base64 on a clear background: up to 24 small ones, or
 * one large. One with nothing to draw is left out. Owner only.
 *
 * `{ state: 'offline' }` (200) when the lane is closed or silent, or the
 * valley is too old to have it; 400 `{ error: 'bad-ids' }` with none to draw.
 */
export const GET: RequestHandler = withDevice(async ({ url }) => {
  const query = picturesQuery(url.searchParams);
  if (!query) return json({ error: 'bad-ids' }, { status: 400 });
  return readOwner('pictures', query, PicturesSchema);
});
