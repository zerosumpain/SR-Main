import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { error, fail } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { listContactsAndGroups } from '$lib/integrations/whatsapp/contacts.server';
import { listGames, saveSettings, sendCommand } from '$lib/integrations/whatsapp/life/store.server';
import { townOf } from '$lib/integrations/whatsapp/life/picture';
import { newState, SEASON_DAYS, type LifeState } from '$lib/integrations/whatsapp/life/types';
import { personOf, tieLine } from '$lib/integrations/whatsapp/life/world';

/**
 * Other Lives: which groups play, and when. John plays too, so this page shows
 * only what the group itself has seen: no secrets, and no one's answers.
 */
async function ownerOr403(event: RequestEvent | Parameters<PageServerLoad>[0]) {
	if (!(await isOwnerRequest(event as RequestEvent))) error(403, 'Forbidden');
}

function summary(s: LifeState) {
	return {
		phase: s.phase,
		asleep: s.asleep,
		season: s.season,
		town: s.people.length ? s.town : '',
		day: s.day?.n ?? 0,
		dayOpen: s.day?.status === 'open',
		players: s.players.filter((p) => !p.left).map((p) => ({ name: p.name, character: personOf(s, p.id)?.name ?? '', job: personOf(s, p.id)?.job ?? '' })),
		ties: s.ties.filter((t) => personOf(s, t.a)?.active && personOf(s, t.b)?.active).map((t) => tieLine(s, t)),
		chronicle: s.chronicle.slice(-12).reverse(),
		// Names, homes and moods, as the group's own pictures show them.
		picture: s.people.length ? townOf(s) : null,
		album: s.album ?? [],
		waiting: s.outbox.length,
		fails: s.fails,
	};
}

export const load: PageServerLoad = async (event) => {
	await ownerOr403(event);
	const { groups } = await listContactsAndGroups();
	let games: Awaited<ReturnType<typeof listGames>> = [];
	let problem = '';
	try {
		games = await listGames();
	} catch (err) {
		console.error('[whatsapp/lives] could not read the games:', err);
		problem = 'The game\'s storage could not be read, so it is off in every group. If this page is new, its database grant has not been applied yet.';
	}
	const by = new Map(games.map((g) => [g.jid, g]));
	return {
		problem,
		seasonDays: SEASON_DAYS,
		groups: groups.map((g) => {
			const game = by.get(g.jid);
			return {
				jid: g.jid,
				name: g.name || 'Unnamed group',
				groupOn: g.enabled,
				enabled: game?.enabled ?? false,
				paused: game?.paused ?? false,
				openHour: game?.openHour ?? 9,
				settleHour: game?.settleHour ?? 19,
				command: game?.command ?? null,
				...summary(game?.state ?? newState()),
			};
		}),
	};
};

export const actions: Actions = {
	save: async (event) => {
		await ownerOr403(event);
		const d = await event.request.formData();
		const jid = String(d.get('jid') ?? '');
		const openHour = Number(d.get('openHour'));
		const settleHour = Number(d.get('settleHour'));
		const { groups } = await listContactsAndGroups();
		if (!groups.some((g) => g.jid === jid)) return fail(404, { jid, error: 'That group is not on the list.' });
		if (![openHour, settleHour].every((h) => Number.isInteger(h) && h >= 6 && h <= 21) || settleHour - openHour < 3)
			return fail(400, { jid, error: 'Leave at least three hours between the morning and the evening.' });
		await saveSettings(jid, { enabled: d.get('enabled') === 'on', paused: d.get('paused') === 'on', openHour, settleHour });
		return { jid, done: 'Saved. The group hears within a minute or two, in waking hours.' };
	},
	next: async (event) => {
		await ownerOr403(event);
		const jid = String((await event.request.formData()).get('jid') ?? '');
		await sendCommand(jid, 'next');
		return { jid, done: 'Moving the story on. Writing takes a minute or two.' };
	},
	reset: async (event) => {
		await ownerOr403(event);
		const jid = String((await event.request.formData()).get('jid') ?? '');
		await sendCommand(jid, 'reset');
		return { jid, done: 'The town is being cleared. If the game is on, a new invitation follows.' };
	},
};
