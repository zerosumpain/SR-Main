/**
 * Linework from inside a post. Owner-gated by hooks.server.ts because it lives
 * under /api/admin; there is deliberately no auth code here.
 *
 *   GET  ?q=&offset=   drawings to choose from
 *   GET  ?run=         how one asked for is going
 *   POST {do:'draw'}   ask for a new one (this is the step that costs money)
 *   POST {do:'keep'}   copy the one chosen into the post's own images
 */
import { json } from '@sveltejs/kit';
import { getPostById } from '$lib/blog';
import { DRAW_MOTIONS, KEEP_AS, type KeepAs } from '$lib/blog/illustrate';
import { askForDrawing, DrawingError, findDrawings, followDrawing, keepDrawing } from '$lib/blog/linework.server';
import type { RequestHandler } from './$types';

const answer = async (work: () => Promise<unknown>) => {
  try {
    return json(await work());
  } catch (e) {
    if (e instanceof DrawingError) return json({ error: e.message }, { status: e.status });
    throw e;
  }
};

export const GET: RequestHandler = ({ url }) => {
  const run = url.searchParams.get('run');
  if (run) return answer(() => followDrawing(run));
  return answer(() => findDrawings(url.searchParams.get('q') ?? '', Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0))));
};

export const POST: RequestHandler = async ({ params, request }) => {
  const id = /^\d+$/.test(params.id) ? Number(params.id) : NaN;
  const post = Number.isSafeInteger(id) ? await getPostById(id) : null;
  if (!post) return json({ error: 'Not found' }, { status: 404 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (k: string, n: number) => (typeof body?.[k] === 'string' ? (body[k] as string).slice(0, n) : '');
  if (body?.do === 'draw') {
    const motion = DRAW_MOTIONS.find((m) => m.key === body.motion)?.key ?? 'moving';
    return answer(async () => ({ run: await askForDrawing({ ask: text('ask', 900), passage: text('passage', 1500), motion, title: post.title }) }));
  }
  if (body?.do === 'keep') {
    const as = KEEP_AS.includes(body.as as KeepAs) ? (body.as as KeepAs) : 'still';
    const version = Math.max(1, Math.floor(Number(body.version) || 1));
    return answer(() => keepDrawing({ postId: id, key: text('key', 64), version, as, alt: text('alt', 500) }));
  }
  return json({ error: 'Say what to do.' }, { status: 400 });
};
