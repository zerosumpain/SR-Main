import { error } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadDesk } from '$lib/releases/desk.server';
import type { PageServerLoad } from './$types';

/**
 * The desk: pull requests across the owner's repositories, the ideas he accepted
 * and the builds he asked for. Owner only — the hook already denies this route
 * to anyone else (it is in no public list or access grant); the 404 here is the
 * second lock, so a future grant on /releases cannot open it by accident.
 *
 * Read live on every load, no cache: the page exists to act, and acting on a
 * five-minute-old picture of a PR is the mistake the merge guards are for.
 */
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(404, 'Not found');
  // Named, so the page can ask for this alone while checks run.
  event.depends('releases:desk');
  return { desk: await loadDesk() };
};
