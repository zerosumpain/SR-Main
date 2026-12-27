import { json, error } from '@sveltejs/kit';
import { invokeLaneFor } from '$lib/server/invoke-auth';
import { buildDaydreamBriefing } from '$lib/daydream/briefing';
import { briefText } from '$lib/today/brief';
import { briefForMessage } from '$lib/today/brief.server';
import type { RequestHandler } from './$types';

/**
 * Yesterday's daydream section, for the morning briefing that SR-Workflows runs.
 *
 * The briefing node used to import `$lib/daydream/briefing` from its own copy of
 * this repository's daydream tree. That copy stopped moving on 26 Sep, so the
 * live briefing kept reading the retired appetite ledger while this one — the
 * only one that runs the D3 build notes — was never called. The daydream engine
 * lives here; so does the one function that summarises it.
 *
 * `brief` is what today comes down to (`$lib/today/brief.ts`), with its words
 * already written: the message is built round it. Null when it could not be made,
 * and the message goes as it did before there was one.
 *
 * Same credential as the tool catalogue beside it. Read-only.
 */
export const GET: RequestHandler = async ({ request }) => {
	if (invokeLaneFor(request) === 'none') throw error(401, 'invalid token');
	const now = new Date();
	const [section, brief] = await Promise.all([
		buildDaydreamBriefing(now),
		briefForMessage(now).catch((err) => {
			console.error('[briefing] today’s brief not read:', err instanceof Error ? err.message : err);
			return null;
		})
	]);
	const words = brief && { day: brief.day, headline: brief.headline, written: brief.written, matters: brief.matters, before: brief.before, text: briefText(brief, now) };
	return json({ ...section, brief: words });
};
