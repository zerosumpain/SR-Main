import { getSetting } from '$lib/server/models/settings';
import { quotaGuard } from '$lib/daydream/budget';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { NEWS_KIND } from '$lib/daydream/news/article';
import { TRIES_MAX, reviewLine, roomToday, sinceFor, slotAt } from '$lib/daydream/news/news';
import { dropUnchecked, loadNewsState, newsMadeToday, reviewNews, saveNewsState, type Wire } from '$lib/daydream/news/news.server';
import { mutedKinds } from '$lib/daydream/thought-store';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import { correlateStories } from '$lib/news/correlate';
import { loadAnchors } from '$lib/news/correlate.server';
import { readNewsStory } from '$lib/news/reader';
import { getNewsFeed } from '$lib/news/sources';
import { recordStories } from '$lib/news/store';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-news';
/** Longer than a read can take: a stopped one is taken up again after this. */
const BUSY_MS = 15 * 60_000;

/** `$lib/news`, handed to the daydream side, which may not import it. */
const wire: Wire = {
  async match(stories) {
    const { anchors } = await loadAnchors();
    if (!anchors.length) return {};
    return Object.fromEntries(correlateStories(stories, anchors, { limit: stories.length }).map((c) => [c.story.key, { score: c.score, names: c.matches.map((m) => m.anchor.name) }]));
  },
  read: (story) => readNewsStory(story.source, story.id),
};

/** Gather, and wait for it to be kept: the review reads the table. */
async function gather(): Promise<void> {
  const feed = await getNewsFeed('top', { force: true });
  await recordStories(feed.stories);
}

/**
 * The news read for him (John, 2026-12-27): twice a day, what is new on the
 * wire is narrowed by code, a model says which if any is worth telling him, and
 * each of those is read whole and written up (`$lib/daydream/news/`). Notes land
 * on the feed and never ring.
 *
 * It wakes often and almost always does nothing: the two reads are due from
 * 07:30 and 17:30 London.
 *
 * Spends the same Codex caps as the think loop: in `SPENDING_ACTIONS`, and
 * `details.quota` below is load-bearing.
 */
export const daydreamNews: ActivityHandler = {
  name: NAME,
  description:
    'The news read for you: twice a day, what is new on the news page is narrowed down by what you keep and open, and up to two articles a day are read whole and written up on the daydream page. No notification. Spends against the Codex caps.',
  defaultCadenceSeconds: 15 * 60,
  defaultEnabled: true,
  defaultActiveHours: { start: '07:30', end: '22:00', tz: 'Europe/London' },
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { outcome: 'skipped', summary: 'daydreaming disabled' };
    const state = await loadNewsState();
    const slot = slotAt(now);
    if (!ctx.asked && (!slot || state.slot === slot)) return { outcome: 'skipped', summary: 'the news is read at 07:30 and 17:30' };
    // The worker's own read, and one asked for by hand in the web process, must not both write the day's two.
    if (state.busyUntil && Date.parse(state.busyUntil) > +now) return { outcome: 'skipped', summary: 'already reading the news' };
    if ((await mutedKinds()).has(NEWS_KIND)) return { outcome: 'skipped', summary: 'news notes are turned off' };
    const room = roomToday(await newsMadeToday(now));
    if (!room) return { outcome: 'skipped', summary: 'today’s two are written' };

    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    if (!verdict.allowed) return { outcome: 'skipped', summary: `budget: ${verdict.reason}` };

    const part = slot ?? 'asked';
    const tried = { slot: part, n: state.tried?.slot === part ? state.tried.n + 1 : 1 };
    // Written before the work, so that a process stopped half way has still used a go.
    await saveNewsState({ ...state, tried, busyUntil: new Date(+now + BUSY_MS).toISOString() });
    await dropUnchecked();

    // A wire that cannot be reached leaves what the news page has already kept.
    await gather().catch((err: unknown) => console.error('[daydream] the wire was not gathered:', errMsg(err)));
    const until = new Date();
    await guard.begin();
    await startedSomething();
    let r: Awaited<ReturnType<typeof reviewNews>> | null = null;
    let failed = 'no answer that could be read';
    try {
      r = await reviewNews({ since: sinceFor(state.at, now), until, now, room, model, wire, again: state.again.map((a) => a.key) });
    } catch (err) {
      failed = errMsg(err);
    }
    const done = !!r?.done;
    // Three goes at one part of the day, then it is let go; the stories wait for the next.
    const again = done ? r!.again.map((key) => ({ key, n: (state.again.find((a) => a.key === key)?.n ?? 0) + 1 })).filter((a) => a.n < TRIES_MAX) : state.again;
    await saveNewsState({ at: done ? until.toISOString() : state.at, slot: done || tried.n >= TRIES_MAX ? slot : state.slot, tried, last: done ? r!.review : state.last, again, busyUntil: null });
    return {
      outcome: done ? 'ok' : 'error',
      // No headline here: this line is read on pages other people can be shown.
      summary: done ? reviewLine(r!.review, now) : `${failed}, so these stories are looked at again`.slice(0, 200),
      // Load-bearing: budget.ts reads `quota` back to enforce the caps.
      details: { quota: await guard.end(), model: model.modelId, ...(r ? { tokens: r.tokens, notes: r.review.shared, read: r.review.read } : {}) },
    };
  },
};
