import { json, error } from '@sveltejs/kit';
import { invokeLaneFor } from '$lib/server/invoke-auth';
import { BRIEFING_PAGE_BASE } from '$lib/briefing/native';
import { buildDaydreamBriefing } from '$lib/daydream/briefing';
import { briefText } from '$lib/today/brief';
import { briefForMessage } from '$lib/today/brief.server';
import { trainingWords, type CoachSaid } from '$lib/server/native-health-coach';
import { getNativeHealthRead } from '$lib/server/native-health-reads';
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
 * `training` is what yesterday and the night mean for today's training, decided and
 * written by the coach in SR-Health. Null when it isn't answering.
 *
 * Same credential as the tool catalogue beside it. Read-only.
 */
export const GET: RequestHandler = async ({ request }) => {
	if (invokeLaneFor(request) === 'none') throw error(401, 'invalid token');
	const now = new Date();
	const [section, brief, training] = await Promise.all([
		buildDaydreamBriefing(now),
		briefForMessage(now).catch((err) => {
			console.error('[briefing] today’s brief not read:', err instanceof Error ? err.message : err);
			return null;
		}),
		getNativeHealthRead('/api/health/coach', { fresh: true })
			.then((said) => trainingWords(said as CoachSaid, BRIEFING_PAGE_BASE))
			.catch((err) => {
				console.error('[briefing] the coach not read:', err instanceof Error ? err.message : err);
				return null;
			})
	]);
	const words = brief && { day: brief.day, headline: brief.headline, written: brief.written, matters: brief.matters, before: brief.before, text: briefText(brief, now) };
	return json({ ...section, brief: words, training });
};
