import { json, error } from '@sveltejs/kit';
import { invokeLaneFor } from '$lib/server/invoke-auth';
import { loadBrain, sectionsFrom } from '$lib/brain/view.server';
import { BRAIN_SECTIONS } from '$lib/brain/types';
import { outside } from '$lib/today/brain-outside.server';
import type { RequestHandler } from './$types';

/**
 * jkai's mind for the pages in SR-Jkai-Core: what it is on, what is next and the
 * factory. The work and its records live here, so Main reads them for Core.
 *
 * OWNER ONLY. The service credential is the owner's lane, as for
 * /api/platform/jkai/today: Core gates the caller before it asks. Read-only.
 *
 * `?sections=runs,factory` narrows it (unknown names are ignored); each section
 * is null when it could not be read, never an error for the rest.
 * `?ambition=<id>` answers that one ambition's page instead, `?note=<id>` one
 * note's and `?roundup=1` Sunday's round-up; each 404 when there is none.
 */
export const GET: RequestHandler = async ({ request, url }) => {
	if (invokeLaneFor(request) === 'none') throw error(401, 'invalid token');
	const ambition = url.searchParams.get('ambition');
	if (ambition) {
		const { openAmbitionPage } = await import('$lib/brain/ambitions.server');
		const page = await openAmbitionPage(ambition);
		return page ? json(page, { headers: { 'cache-control': 'private, no-store' } }) : json({ error: 'That ambition is not there.' }, { status: 404 });
	}
	const note = url.searchParams.get('note');
	if (note) {
		const { loadNotePage } = await import('$lib/brain/notes.server');
		const page = await loadNotePage(note);
		return page ? json(page, { headers: { 'cache-control': 'private, no-store' } }) : json({ error: 'That note is not there.' }, { status: 404 });
	}
	if (url.searchParams.get('roundup') === '1') {
		const { loadRoundUpPage } = await import('$lib/brain/notes.server');
		const page = await loadRoundUpPage();
		return page ? json(page, { headers: { 'cache-control': 'private, no-store' } }) : json({ error: 'There has not been a round-up yet.' }, { status: 404 });
	}
	return json(await loadBrain(sectionsFrom(url, BRAIN_SECTIONS), outside), { headers: { 'cache-control': 'private, no-store' } });
};
