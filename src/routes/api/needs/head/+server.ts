// GET → { says, chat, now }, or with ?chat=1 { chat, now }: what jkai's head has for him on whatever page he is on
// ($lib/jkai-head). Owner only.
import { error, json } from '@sveltejs/kit';
import { loadChat, loadHead } from '$lib/jkai-head/head.server';
import { isOwnerRequest } from '$lib/server/owner';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'owner access required');
  const chat = loadChat().catch((err) => {
    console.error('[jkai-head] his turns not read:', err instanceof Error ? err.message : err);
    return null;
  });
  const says = event.url.searchParams.get('chat') === '1' ? {} : { says: await loadHead() };
  // `now`, because the page sets these times against its own clock.
  return json({ ...says, chat: await chat, now: new Date().toISOString() }, { headers: { 'cache-control': 'private, no-store' } });
};
