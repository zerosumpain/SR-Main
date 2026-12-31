import { isHeld } from '$lib/brain/hold.server';
import { briefSlotAt } from '$lib/news/brief';
import { loadBriefState, readTheNews, saveBriefState } from '$lib/news/brief.server';
import { getNewsFeed } from '$lib/news/sources';
import { recordStories } from '$lib/news/store';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

/** Goes at one of the day's briefs before it is let go. */
const TRIES = 3;
/** From each wire: twice a front page, so a story is followed on its way down too. */
const DEPTH = 50;

/**
 * The news desk's own clock (John, 2026-12-28).
 *
 * Every twenty minutes it takes a reading of every story on the wires: how fast
 * one is moving can only be told from two looks at it, and until this the only
 * looks were his. That costs no model anything. Three times a day the same tick
 * also writes the top of the news page, which is four calls at most (`$lib/news/brief.server`).
 *
 * It tells nobody. A quiet day is not an error.
 */
export const newsPulse: ActivityHandler = {
  name: 'news-pulse',
  description:
    'Takes a reading of every story on the news wires, so the news page can show what is speeding up. At 06:45, 12:15 and 17:15 it also writes the summary at the top of that page and reads the bigger stories against your graph. No notification.',
  defaultCadenceSeconds: 20 * 60,
  defaultEnabled: true,
  defaultConfig: {},

  async run(ctx) {
    const now = new Date(ctx.now);
    const feed = await getNewsFeed('top', { force: true, limit: DEPTH });
    await recordStories(feed.stories);
    const down = feed.sources.filter((s) => !s.ok).length;
    const took = `${feed.stories.length} stories read${down ? `, ${down} ${down === 1 ? 'wire' : 'wires'} down` : ''}`;

    const state = await loadBriefState();
    const due = briefSlotAt(now);
    if (!ctx.asked && (!due || state.slot === due)) return { outcome: 'ok', summary: took };
    // The readings carry on through Hold. The summary is jkai's thinking, so it waits.
    if (!ctx.asked && (await isHeld())) return { outcome: 'ok', summary: `${took}; the summary waits, on hold` };

    const slot = due ?? 'asked';
    const n = state.tried?.slot === slot ? state.tried.n + 1 : 1;
    // Before the work, so that a process stopped half way has still used a go.
    await saveBriefState({ ...state, tried: { slot, n } });
    await startedSomething();
    const { brief, judged } = await readTheNews(now, slot, feed.stories);
    const done = brief !== null;
    await saveBriefState({ brief: brief ?? state.brief, slot: done || n >= TRIES ? due : state.slot, tried: { slot, n } });
    return {
      outcome: done ? 'ok' : 'error',
      summary: `${took}; ${done ? 'the summary is written' : 'no summary fit to print came back'}${judged === null ? ', relevance not read' : `, ${judged} read for relevance`}`,
      details: { stories: feed.stories.length, headlines: brief?.headlines.length ?? 0, threads: brief?.threads.length ?? 0, judged },
    };
  },
};
