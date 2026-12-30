import { getSetting } from '$lib/server/models/settings';
import { quotaGuard, type Depth } from '$lib/daydream/budget';
import { localDay } from '$lib/daydream/features/build';
import type { Came, Fired, Habit } from '$lib/daydream/habits/habits';
import type { Moment } from '$lib/daydream/habits/moment';
import { checkWords, type Look } from '$lib/daydream/looks';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { runThink } from '$lib/daydream/think/run';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-habits';

const ROUNDS_BY_DEPTH: Record<Depth, number> = { minimal: 3, standard: 4, deep: 5 };

/**
 * A look set off by a moment and not by the clock (John, 2026-12-27): he has
 * turned up somewhere and stayed, he is home after a day out, something in the
 * diary is close, or it is a time of the week he has set aside. Which ones, and
 * what each thinks about, are his to say on /jkai/daydreams/schedule.
 *
 * Every two minutes, and almost every run is a read or two. When a moment comes,
 * code gathers what of his bears on it; with nothing, no model is asked. One
 * occasion is looked at once. It does not wait for a quiet moment: the moment is
 * the point.
 *
 * Shares the Codex caps with every other look (`SPENDING_ACTIONS`).
 */
export const daydreamHabits: ActivityHandler = {
  name: NAME,
  description:
    'Habits: looks set off by a moment rather than the clock. Settled somewhere away from home, home after hours out, something in the diary close, or a set time of the week. What the owner already holds that bears on it is gathered by code; only then is a model asked, for one note at most. Set on the Schedule page. Spends against the Codex caps.',
  defaultCadenceSeconds: 120,
  defaultEnabled: true,
  defaultActiveHours: { start: '06:00', end: '23:00', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };
    const { askedDone, loadHabits, momentOf, noteFired } = await import('$lib/daydream/habits/habits.server');
    const { habits, fired, asked } = await loadHabits();

    // One he has just pressed for goes first, on or off. One look a run.
    const wanted = asked ? habits.find((h) => h.id === asked) : undefined;
    let h: Habit | null = null;
    let m: Awaited<ReturnType<typeof momentOf>> = null;
    const errors: string[] = [];
    for (const x of [...(wanted ? [wanted] : []), ...habits.filter((y) => y.on && y !== wanted)]) {
      const pressed = x === wanted;
      try {
        m = await momentOf(x, fired, now, pressed);
      } catch (err) {
        errors.push(`${x.when.kind}: ${errMsg(err)}`);
      }
      if (m) { h = x; break; }
      if (pressed) await noteFired({ habit: x.id, key: `asked:${now.toISOString()}`, at: now.toISOString(), came: 'nowhere', about: '', things: 0, rang: false });
    }
    if (asked) await askedDone();
    if (!h || !m) return errors.length ? { outcome: 'error', summary: `moments not read: ${errors.join('; ')}`.slice(0, 300) } : { outcome: 'skipped', summary: 'no moment has come' };

    const record = (came: Came, things: number, more: Partial<Fired> = {}) =>
      noteFired({ habit: h.id, key: asked === h.id ? `asked:${now.toISOString()}` : m!.key, at: now.toISOString(), came, about: m!.about, things, rang: false, ...more });
    const moment: Moment = { ...m, found: await m.gather() };
    const n = moment.found.length;
    // Never the place or the entry: this line is read on pages other people can be shown.
    const seen = `a habit (${h.when.kind}) · ${n} thing${n === 1 ? '' : 's'} that may bear on it`;
    if (!n && !moment.anyway) {
      await record('empty', 0);
      return { outcome: 'ok', summary: seen };
    }

    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    if (!verdict.allowed) {
      await record('budget', n);
      return { outcome: 'skipped', summary: `budget: ${verdict.reason} · ${seen}` };
    }

    const [{ momentRules }, { openLook }, { loadVotes }, here, { mayRing }, { THERE }, { STREAM_LABEL }] = await Promise.all([
      import('$lib/daydream/habits/moment'), import('$lib/daydream/looks.server'), import('$lib/daydream/joined/joined.server'), import('$lib/daydream/here/here.server'),
      import('$lib/daydream/here/here'), import('$lib/daydream/here/visit'), import('$lib/daydream/joined/shape'),
    ]);
    const today = localDay(now);
    const settled = h.when.kind === 'settled';
    const state = await here.loadHereState();
    const group = {
      title: `${h.name}${moment.about && moment.about !== h.name ? `: ${moment.about}` : ''}`, because: ['Its moment had come'], points: here.THERE_POINTS,
      parts: [{ stream: settled ? STREAM_LABEL.place : 'Moment', title: moment.about }, ...moment.found.map((t) => ({ stream: STREAM_LABEL[t.stream], title: t.title }))],
    };
    await guard.begin();
    await startedSomething();
    const live = await openLook({ kind: 'joined', items: [], groups: [{ ...group, score: THERE }] }, now);
    try {
      const rules = momentRules(h, moment, await loadVotes(now).catch(() => ({})), { mayRing: h.ring && (!settled || mayRing(state, today)) });
      const r = await runThink({ now, maxRounds: ROUNDS_BY_DEPTH[verdict.status.plan.depth], joined: rules, onStep: live.step, onCheck: live.checking });
      const looked = !(r.error && r.rounds === 0);
      const said = r.joined?.said.includes(moment.ref) ?? false;
      const held = r.joined?.held.includes(moment.ref) ?? false;
      const why = r.joined?.left.find((l) => l.key === moment.ref)?.why ?? r.passed?.[moment.ref];
      const look: Look = {
        kind: 'joined', waiting: 1, missed: null, items: [], steps: r.steps, refused: r.rejected, checks: r.checks,
        groups: [{ ...group, key: moment.ref, promise: THERE, came: !looked ? 'unread' : said ? 'note' : held ? 'held' : 'passed', ...(r.joined?.worth[moment.ref] ?? {}), ...(why ? { why } : {}) }],
      };
      const rang = r.notified > 0;
      await record(!looked ? 'unread' : said ? 'note' : 'nothing', n, { rang });
      if (rang && settled) await here.saveHereState({ ...state, rang: [...state.rang.filter((d) => d === today), today] });
      return {
        outcome: r.error && !said ? 'error' : 'ok',
        summary: [seen, `${said ? r.notes.created : 0} worth saying`, ...checkWords(r.checks), ...(rang ? ['1 sent'] : []), ...(r.error ? [`error: ${r.error}`] : [])].join(' · ').slice(0, 300),
        details: { quota: await guard.end(), depth: verdict.status.plan.depth, model: model.modelId, tokens: r.tokens, notes: said ? r.notes.created : 0, noteKeys: said ? r.notes.createdKeys : [], look },
      };
    } catch (err) {
      await record('unread', n);
      return { outcome: 'error', summary: errMsg(err).slice(0, 300), details: { quota: await guard.end() } };
    } finally {
      await live.close();
    }
  },
};
