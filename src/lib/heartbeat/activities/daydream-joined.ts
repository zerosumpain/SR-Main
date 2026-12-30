import { getSetting } from '$lib/server/models/settings';
import { shouldWait } from '$lib/heartbeat/idle';
import { listChatJobs } from '$lib/jkai/chat/activity';
import { quotaGuard, type Depth } from '$lib/daydream/budget';
import { patienceMs } from '$lib/daydream/pace';
import { loadPace, sitsOut } from '$lib/daydream/pace.server';
import { activeNow } from '$lib/brain/ambitions.server';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { runThink } from '$lib/daydream/think/run';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import { localDay } from '$lib/daydream/features/build';
import { groupTitle, groupsIn, linksIn, type Group } from '$lib/daydream/joined/join';
import { joinedRules, meets, remember, toJudge } from '$lib/daydream/joined/judge';
import { bearingDeg, metresBetween } from '$lib/home/presence/cluster';
import { CONTEXT_LABEL } from '$lib/daydream/joined/context';
import { TIE_LABEL } from '$lib/daydream/joined/lift';
import { STREAM_LABEL, datesInWords } from '$lib/daydream/joined/shape';
import { PROMISE_MIN, promise, promisePoints } from '$lib/daydream/joined/worth';
import { checkWords, type Look, type LookPart } from '$lib/daydream/looks';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-joined';

interface JoinedConfig {
  /** Wait if the owner messaged inside this window, for an hour at most (`shouldWait`). */
  idleWindowMinutes?: number;
  /** Groups put to the model in one cycle. */
  groups?: number;
}

type Home = { lat: number; lon: number } | null;
const partsOf = (g: Group, home: Home): LookPart[] => g.traces.map((t) => ({
  stream: STREAM_LABEL[t.stream], title: t.title, on: t.day, days: [...new Set(t.dates)].sort().slice(0, 8),
  ...(t.contexts?.length ? { contexts: t.contexts.map((c) => CONTEXT_LABEL[c]) } : {}), ...(t.subjects?.length ? { about: t.subjects.map((s) => s.slice(s.indexOf(':') + 1)) } : {}),
  ...(t.who?.length ? { who: t.who } : {}), ...(t.span ? { span: t.span } : {}), ...(t.hours ? { hours: t.hours } : {}), ...(t.at && home ? { at: { name: t.at.name, km: Math.round(metresBetween(home.lat, home.lon, t.at.lat, t.at.lon) / 1000), deg: Math.round(bearingDeg(home.lat, home.lon, t.at.lat, t.at.lon)) } } : {}),
}));
/** What tied it together, for the page to say and for the record to count. */
const tiesOf = (g: Group) => (g.ties ? { ties: g.ties.map((t) => TIE_LABEL[t]), basis: { ties: [...g.ties], contexts: meets(g) }, relevance: g.relevance } : {});

const DEFAULTS: Required<JoinedConfig> = { idleWindowMinutes: 10, groups: 4 };

/** The things are already on cards, so the rounds are for checking. */
const ROUNDS_BY_DEPTH: Record<Depth, number> = { minimal: 2, standard: 3, deep: 4 };

/**
 * What goes together across his email, calendar, documents, trips, chats,
 * research, activities, places and recordings, once an hour (John, 2026-12-25).
 *
 * Code finds what shares something rare and scores what there is to lose, for
 * nothing. Only the best few not yet looked at go to a model, which has to say
 * what knowing BOTH is worth to him. Under the bar it is written down as left
 * and he is not shown it (`$lib/daydream/joined/`).
 *
 * Spends the same Codex caps as the think loop: in `SPENDING_ACTIONS`, and
 * `details.quota` below is load-bearing.
 */
export const daydreamJoined: ActivityHandler = {
  name: NAME,
  description:
    'What goes together: once an hour, things from different streams (email facts, calendar, documents, trips, chats, research, activities, places, recordings) that share something rare are grouped by code, and the few with most at stake go in front of a think cycle. A note must join two streams and say what knowing both is worth; under the bar it is recorded and not shown. Spends against the Codex caps.',
  defaultCadenceSeconds: 60 * 60,
  defaultEnabled: true,
  defaultActiveHours: { start: '06:00', end: '23:00', tz: 'Europe/London' },
  defaultConfig: DEFAULTS as unknown as Record<string, unknown>,

  async run(ctx) {
    const cfg = { ...DEFAULTS, ...(ctx.config as JoinedConfig) };
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };

    const running = ctx.asked ? [] : (await listChatJobs()).filter((j) => j.status === 'running');
    if (running.length > 0) return { outcome: 'skipped', summary: `${running.length} job(s) in flight — not spare` };
    if (!ctx.asked && (await shouldWait(ctx.action.id, cfg.idleWindowMinutes * 60_000, patienceMs(await loadPace())))) return { outcome: 'skipped', summary: 'waiting for a quiet moment, as you were talking to jkai' };

    // With an ambition on, every other wake is left out. A join only rings with a date a week or less away, so none is missed by it.
    if (!ctx.asked && (await sitsOut(ctx.action, now))) return { outcome: 'skipped', summary: 'looked at half as often while you have an ambition on' };

    const { loadTraces } = await import('$lib/daydream/joined/traces.server');
    const { household, loadJoinedState, loadTally, loadVotes, saveJoinedState } = await import('$lib/daydream/joined/joined.server');
    const today = localDay(now);
    const [{ traces: raw, missing }, before, votes, record, who] = await Promise.all([loadTraces(now, { answers: true }), loadJoinedState(), loadVotes(now), loadTally(now), household()]);

    // Labelling asks a model, so it is inside the same caps as the look.
    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    const budget = verdict.status;
    const { placeAll } = await import('$lib/daydream/joined/place-all.server');
    if (verdict.allowed) await guard.begin();
    const { traces, graph, labels, home } = await placeAll(raw, who, now, { ask: verdict.allowed });
    const found = groupsIn(traces, linksIn(traces, today, graph), record);
    const aims = await activeNow();
    const score = (g: Group) => promise(g, today, aims);
    const points = (g: Group) => promisePoints(g, today, aims);
    const groups = toJudge(found, before, today, { limit: Math.max(1, Math.min(6, cfg.groups)), min: PROMISE_MIN, aims });
    const state = { ...before, last: { at: now.toISOString(), traces: traces.length, groups: found.length, missing } };
    const seen = `${traces.length} things · ${found.length} group${found.length === 1 ? '' : 's'}${missing.length ? ` · not read: ${missing.join(', ')}` : ''}${labels.asked ? ` · ${labels.asked} labelled, ${labels.waiting} to go` : ''}${labels.error ? ` · labelling stopped: ${labels.error}` : ''}`;
    const counts = { traces: traces.length, groups: found.length, judged: groups.length, missing, labels };
    if (!groups.length) {
      await saveJoinedState(state);
      // The labelling was spent all the same.
      return { outcome: 'skipped', summary: `${seen} · nothing new worth a look`, details: { ...(labels.asked ? { quota: await guard.end() } : {}), ...counts } };
    }
    if (!verdict.allowed) return { outcome: 'skipped', summary: `budget: ${verdict.reason} · ${seen}`, details: { budget, ...counts } };

    await startedSomething();
    const { openLook } = await import('$lib/daydream/looks.server');
    const live = await openLook({ kind: 'joined', items: [], groups: groups.map((g) => ({ title: groupTitle(g), score: score(g), points: points(g), parts: partsOf(g, home), because: g.why.map(datesInWords), ...tiesOf(g) })) }, now);
    let result;
    try {
      result = await runThink({ now, maxRounds: ROUNDS_BY_DEPTH[budget.plan.depth], joined: joinedRules(groups, votes, today, aims), onStep: live.step, onCheck: live.checking });
    } catch (err) {
      return { outcome: 'error', summary: errMsg(err) };
    } finally {
      await live.close();
    }
    const quota = await guard.end();

    // A model that never answered judged nothing, and the groups wait. One that
    // answered badly did look, and asking again would loop on it.
    const looked = !(result.error && result.rounds === 0);
    const left = result.joined?.left ?? [];
    const said = new Set(result.joined?.said ?? []);
    // What it gave as its reason for a group it wrote nothing about. Items are "<group>#<ref>" (`joinedRules`).
    // It may give one for each card: all of them are its reason, and the last alone read as if it were about something else.
    const passed = new Map<string, string>();
    for (const [id, why] of Object.entries(result.passed ?? {})) {
      const g = groups[Number(id.split('#')[0])];
      const was = g && passed.get(g.key);
      if (g && !was?.includes(why)) passed.set(g.key, was ? `${was} ${why}` : why);
    }
    const why = groups.filter((g) => passed.has(g.key) && !said.has(g.key) && !left.some((l) => l.key === g.key)).map((g) => ({ key: g.key, title: groupTitle(g), why: passed.get(g.key)!, worth: null }));
    const after = looked ? remember(state, groups, said, [...left, ...why], today) : state;
    const ranked = found.map((g) => ({ key: g.key, p: score(g) })).filter((x) => !groups.some((g) => g.key === x.key)).sort((a, b) => b.p - a.p);
    const look: Look = {
      kind: 'joined', waiting: found.length, missed: ranked[0]?.p ?? null, items: [], steps: result.steps ?? [], refused: result.rejected, checks: result.checks ?? [],
      groups: groups.map((g) => {
        const w = result.joined?.worth?.[g.key];
        return {
          key: g.key, title: groupTitle(g), because: g.why.map(datesInWords), parts: partsOf(g, home), promise: score(g), points: points(g), ...tiesOf(g),
          came: !looked ? 'unread' : said.has(g.key) ? 'note' : result.joined?.held?.includes(g.key) ? 'held' : 'passed', ...(w ?? {}), ...(!w && passed.has(g.key) ? { why: passed.get(g.key) } : {}),
          ...(result.joined?.held?.includes(g.key) ? { why: left.find((l) => l.key === g.key && l.why)?.why } : {}),
        };
      }),
    };
    // An answer that could not be read says nothing about what it left out.
    await saveJoinedState(result.error ? { ...after, left: state.left } : after);

    const n = result.notes;
    // All three are in the look.
    const { steps: _steps, passed: _passed, checks: _checks, ...rest } = result;
    return {
      outcome: result.error && n.proposed === 0 ? 'error' : 'ok',
      summary: [
        seen, `${groups.length} looked at`, `${n.proposed} worth saying (${n.created} new${n.merged ? `, ${n.merged} merged` : ''})`,
        ...(left.length > (result.joined?.held?.length ?? 0) ? [`${left.length - (result.joined?.held?.length ?? 0)} under the bar`] : []), ...checkWords(result.checks), ...(result.notified ? [`${result.notified} sent`] : []),
        `audit dropped ${result.rejected.length}`, ...(looked ? [] : ['kept for the next cycle']), ...(result.error ? [`error: ${result.error}`] : []),
      ].join(' · '),
      // Load-bearing: budget.ts reads `quota` back to enforce the caps.
      details: { quota, depth: budget.plan.depth, model: model.modelId, ...rest, ...counts, look },
    };
  },
};
