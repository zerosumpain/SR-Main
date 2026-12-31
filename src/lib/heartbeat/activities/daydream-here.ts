import { getSetting } from '$lib/server/models/settings';
import { quotaGuard, type Depth } from '$lib/daydream/budget';
import { afterLook, mayRing } from '$lib/daydream/here/here';
import { THERE, placeRef, visitRules } from '$lib/daydream/here/visit';
import { localDay } from '$lib/daydream/features/build';
import { owed, type Came } from '$lib/daydream/habits/habits';
import { checkWords, type Look } from '$lib/daydream/looks';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { runThink } from '$lib/daydream/think/run';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-here';

const ROUNDS_BY_DEPTH: Record<Depth, number> = { minimal: 3, standard: 4, deep: 5 };

/**
 * Something he already has that is useful where he is, or where he is going
 * (John, 2026-12-25): a voucher for a shop in the centre he has walked into, or
 * at his parents' the holiday they could book together.
 *
 * Every two minutes, because it is no use an hour later. Almost every run is one
 * read of his trail. Once a day at a place, two things are tried in turn: the
 * shops there against his email (`here/here.ts`), and, if that rang for nothing,
 * a think cycle about the visit itself (`here/visit.ts`). Neither calls a model
 * unless code has found something to ask about. It does not wait for a quiet
 * moment: being out is the moment.
 *
 * Spends the same Codex caps as the think loop: in `SPENDING_ACTIONS`, and
 * `details.quota` below is load-bearing.
 */
export const daydreamHere: ActivityHandler = {
  name: NAME,
  description:
    'Useful here: when the owner settles at a place, or is clearly on the way to one, what he already holds is checked for something that place makes useful. At shops, vouchers, rewards and collections in his email, read whole and checked by code. Anywhere else, above all somebody’s home, a think cycle over his plans, mail, calendar and chats that must rest on a real thing and say what it is worth. At most one ring a stop and two a day. Spends against the Codex caps, only when there is something to ask about.',
  defaultCadenceSeconds: 120,
  defaultEnabled: true,
  defaultActiveHours: { start: '07:00', end: '22:00', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };
    const { THERE_POINTS, loadHereState, partsOf, saveHereState, tellHim, visitTo, whatHeHolds, whereHeIs } = await import('$lib/daydream/here/here.server');
    const { loadHabits, noteFired } = await import('$lib/daydream/habits/habits.server');
    const [state, { habits, fired }] = await Promise.all([loadHereState(), loadHabits()]);
    // Two of his habits are this one's work, set on the Schedule page.
    const habit = (id: 'settled' | 'heading') => habits.find((h) => h.id === id && h.on);
    const [stay, road] = [habit('settled'), habit('heading')];
    if (!stay && !road) return { outcome: 'skipped', summary: 'both of its habits are off' };
    const at = await whereHeIs(now, state, { settled: stay?.when.kind === 'settled' ? stay.when.minutes : null, heading: !!road });
    if (!at) return { outcome: 'skipped', summary: 'nowhere new' };
    const h = (at.arriving ? road : stay)!;

    const today = localDay(now);
    const place = at.place.id;
    const key = `${today}:${place}`;
    if (!owed(fired, h, key, now)) return { outcome: 'skipped', summary: 'that habit has had its looks for today' };
    const record = (came: Came, things: number, rang = false) => noteFired({ habit: h.id, key, at: now.toISOString(), came, about: at.place.name, things, rang });
    const here = await whatHeHolds(at, state, now);
    const trip = await visitTo(at, state, now);
    // Never the place's name: this line is read on pages other people can be shown.
    const seen = [at.arriving ? 'on the way somewhere' : 'somewhere new', `${here.found.length} email${here.found.length === 1 ? '' : 's'} for ${here.shops} shop${here.shops === 1 ? '' : 's'}`, ...(trip ? [`${trip.found.length} thing${trip.found.length === 1 ? '' : 's'} that may bear on it`] : [])].join(' · ');
    if (!here.found.length && !trip) {
      await saveHereState(afterLook(state, place, today, { done: true, settled: [], rang: false }));
      await record('empty', 0);
      return { outcome: 'ok', summary: seen };
    }

    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    if (!verdict.allowed) return { outcome: 'skipped', summary: `budget: ${verdict.reason} · ${seen}` };

    await guard.begin();
    await startedSomething();
    const look: Look = { kind: 'joined', waiting: here.found.length + (trip ? 1 : 0), missed: null, items: [], groups: [], steps: [], refused: [] };
    const tokens = { prompt: 0, completion: 0 };
    const what = { done: true, settled: [] as string[], rang: false, visited: false };
    const errors: string[] = [];
    let notes = 0;
    const noteKeys: string[] = [];

    if (here.found.length) {
      try {
        const r = await tellHim(here, state, now, h.ring);
        Object.assign(what, { done: r.done, settled: r.settled, rang: r.rang });
        notes += r.notes;
        look.groups.push(...r.looked);
        tokens.prompt += r.tokens.prompt;
        tokens.completion += r.tokens.completion;
        if (!r.done) errors.push(...r.left);
      } catch (err) {
        what.done = false;
        errors.push(errMsg(err));
      }
    }

    // One thing at a time: a voucher that rang is enough for one stop.
    if (trip && !what.rang) {
      const { visit, found } = trip;
      const title = `${visit.arriving ? 'On the way to' : 'At'} ${visit.name}`;
      const group = { title, because: ['You are there, or nearly'], parts: partsOf(visit, found), points: THERE_POINTS };
      const { openLook } = await import('$lib/daydream/looks.server');
      const { loadVotes } = await import('$lib/daydream/joined/joined.server');
      const live = await openLook({ kind: 'joined', items: [], groups: [{ ...group, score: THERE }] }, now);
      try {
        const rules = visitRules(visit, found, await loadVotes(now).catch(() => ({})), { mayRing: h.ring && mayRing(state, today), ask: h.ask });
        const r = await runThink({ now, maxRounds: ROUNDS_BY_DEPTH[verdict.status.plan.depth], joined: rules, onStep: live.step, onCheck: live.checking });
        const key = placeRef(visit);
        const looked = !(r.error && r.rounds === 0);
        const said = r.joined?.said.includes(key) ?? false;
        const held = r.joined?.held.includes(key) ?? false;
        const why = r.joined?.left.find((l) => l.key === key)?.why;
        look.groups.push({ ...group, key, promise: THERE, came: !looked ? 'unread' : said ? 'note' : held ? 'held' : 'passed', ...(r.joined?.worth[key] ?? {}), ...(why ? { why } : {}) });
        look.steps = r.steps;
        look.refused = r.rejected;
        look.checks = r.checks;
        notes += said ? r.notes.created : 0;
        if (said) noteKeys.push(...(r.notes.createdKeys ?? []));
        what.visited = looked;
        what.rang = r.notified > 0;
        what.done &&= looked;
        tokens.prompt += r.tokens.prompt;
        tokens.completion += r.tokens.completion;
        if (r.error) errors.push(r.error);
      } catch (err) {
        what.done = false;
        errors.push(errMsg(err));
      } finally {
        await live.close();
      }
    }

    await saveHereState(afterLook(state, place, today, what));
    await record(notes ? 'note' : what.done ? 'nothing' : 'unread', here.found.length + (trip?.found.length ?? 0), what.rang);
    return {
      outcome: errors.length && !notes ? 'error' : 'ok',
      summary: [seen, `${notes} worth saying`, ...checkWords(look.checks), ...(what.rang ? ['1 sent'] : []), ...(errors.length ? [`error: ${errors.join('; ')}`] : [])].join(' · ').slice(0, 300),
      // Load-bearing: budget.ts reads `quota` back to enforce the caps.
      details: { quota: await guard.end(), depth: verdict.status.plan.depth, model: model.modelId, tokens, notes, noteKeys, look },
    };
  },
};
