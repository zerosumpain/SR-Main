import { toSettle } from '$lib/home/presence/diary';
import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { activityOf, type PersonActivity } from '$lib/home/presence/activity';
import { localClock } from '$lib/home/presence/forecast';
import { errMsg } from '$lib/home/presence/types';

// Patterns and forecast — the OWNER's page: what the family is likely to do
// next, from ninety days of what it has done and the family diary as jkai read
// it; how often that has been right; and the patterns themselves. Built nightly
// (`patterns.server`), so the load reads what is stored and narrows it to
// `?person=`; only "where next" is worked out now, and it streams in. Not in the
// access catalogue, so the hook refuses anyone else; the load and the actions
// check again. A member gets their own share of the forecast on /home/people.

export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
  event.setHeaders({ 'cache-control': 'private, no-store' });
  const [{ loadPatterns }, trips, { loadForecast, loadHolidays }, { loadDigest }, { loadScorecard }, { loadDiary }, { listMembers }] = await Promise.all([
    import('$lib/home/presence/patterns.server'), import('$lib/home/presence/trip-log.server'), import('$lib/home/presence/forecast.server'), import('$lib/home/presence/forecast-digest.server'),
    import('$lib/home/presence/forecast-eval.server'), import('$lib/home/presence/diary.server'), import('$lib/home/presence/members'),
  ]);
  const now = new Date(), today = localClock(now).date;
  const quiet = (what: string) => (err: unknown) => { console.error(`[patterns] ${what} not read:`, errMsg(err)); return null; };
  // Twelve weeks of days for the activity chart; the trips themselves stay here but for the latest.
  const [report, log, ahead, digest, scorecard, holidays, diary, members] = await Promise.all([
    loadPatterns(),
    trips.loadLog(new Date(Date.parse(`${today}T12:00:00Z`) - 85 * 86_400_000).toISOString().slice(0, 10), today, now).catch(quiet('trip log')),
    trips.loadAhead(now).catch(quiet('week ahead')),
    loadDigest().catch(quiet('digest')), loadScorecard().catch(quiet('scorecard')), loadHolidays().catch(() => []), loadDiary(now).catch(quiet('diary')), listMembers(),
  ]);
  const asked = event.url.searchParams.get('person');
  // A person who is not in the report is ignored, not an error — as on /home/people.
  const person = report?.people.some((p) => p.subject === asked) ? asked : null;
  const names = Object.fromEntries((log?.people ?? []).map((p) => [p.subject, p.name]));
  return {
    report, person, ahead, names, today,
    // Streamed: a month of trail is read for it.
    odds: loadForecast({ kind: 'owner' }, 28, null, now).then((r) => r.forecast.odds.filter((o) => !person || o.subject === person)).catch(quiet('forecast')),
    digestAt: digest?.generatedAt ?? null,
    changes: (digest?.changes ?? []).filter((c) => !person || c.subject === person),
    health: Object.entries(digest?.health ?? {}).filter(([subject]) => !person || subject === person).map(([subject, week]) => ({ subject, ...week })),
    scorecard: scorecard?.latest ?? null,
    holidays,
    /** Null: it could not be read, which is not an empty diary. */
    diary: diary?.filter((i) => i.on.some((o) => o.to >= today) || toSettle(i)) ?? null,
    everyone: Object.fromEntries(members.map((m) => [m.subject, m.displayName])),
    latest: (log?.trips ?? []).filter((t) => !person || t.subject === person).slice(-60).reverse(),
    placeNames: Object.fromEntries(Object.entries(log?.places ?? {}).map(([id, p]) => [id, p.name])),
    activity: log ? log.people.map((p) => activityOf(p.subject, log.days, today, p.child)).filter((a): a is PersonActivity => !!a) : [],
  };
};

export const actions: Actions = {
  rebuild: async (event) => {
    if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
    const { runPatterns } = await import('$lib/home/presence/patterns.server');
    try {
      // Three batches of new place lookups at most, no map fetches (Overpass
      // can take minutes) and no month sums: the owner is waiting; the night does the rest.
      const r = await runPatterns(new Date(), 3, 0, false);
      return { rebuilt: r.people.length };
    } catch (err) {
      return fail(500, { error: errMsg(err) });
    }
  },
  /** Days off school, typed in. */
  holidays: async (event) => {
    if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
    const form = await event.request.formData();
    const from = form.getAll('from').map(String), to = form.getAll('to').map(String), label = form.getAll('label').map(String);
    const rows = from.map((f, i) => ({ from: f.trim(), to: (to[i] ?? '').trim() || f.trim(), label: label[i] ?? '' })).filter((r) => r.from);
    const { saveHolidays } = await import('$lib/home/presence/forecast.server');
    try {
      const saved = await saveHolidays(rows);
      return { saved: saved.length, dropped: rows.length - saved.length };
    } catch (err) {
      return fail(500, { holidayError: errMsg(err) });
    }
  },
  /** His word on what a diary entry means. */
  diary: async (event) => {
    if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
    const form = await event.request.formData();
    const { ruleOnDiary } = await import('$lib/home-check/rule.server');
    try {
      const r = await ruleOnDiary(String(form.get('key') ?? ''), String(form.get('effect') ?? ''), form.getAll('who').map(String));
      return r.ok ? { ruled: r.title } : fail(400, { diaryError: r.error });
    } catch (err) {
      return fail(500, { diaryError: errMsg(err) });
    }
  },
};
