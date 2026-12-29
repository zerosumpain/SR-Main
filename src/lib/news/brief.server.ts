// Writing the brief, and reading the stories over the bar against his graph.
//
// TWO CALLS, KEPT APART. The brief is written from public pages and is shown to
// every reader of the news, so nothing of his is in its prompt. The relevance
// call holds names out of his graph, so it is given headlines and nothing
// longer, and what it returns goes on his desk only. Neither has a tool.

import { getLLMClient } from '$lib/llm/client';
import { runToolLoop } from '$lib/llm/tool-loop';
import { fence, objectIn } from '$lib/daydream/news/news';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { resolveBriefingModel } from '$lib/server/models/workload-settings';
import { briefPrompt, COMMENT_CHARS, isPublicLane, OPENING_CHARS, pickHeadlines, readBrief, type Brief, type Material } from './brief';
import { topComments } from './comments';
import { correlateStories } from './correlate';
import { loadAnchors } from './correlate.server';
import { pulses, significance, type Pulse } from './pulse';
import { readNewsStory } from './reader';
import { JUDGED_AT_ONCE, JUDGED_PER_CALL, judgePrompt, overTheBar, readVerdicts } from './relevance';
import { keepVerdicts, loadLenses, loadVerdicts } from './relevance.server';
import { currentWire } from './store';
import { topicsOf } from './taste';
import { loadOwnerTaste } from './taste.server';
import type { NewsStory } from './types';

const BRIEF_KEY = 'news.brief';
const TIMEOUT_MS = 120_000;
const ACTIVITY = 'news-desk';
const PUBLIC_TURN = 0.75;

export interface BriefState {
  brief: Brief | null;
  /** The last one due that was written, or given up on. */
  slot: string | null;
  tried: { slot: string; n: number } | null;
}
export const loadBriefState = async (): Promise<BriefState> => ({ brief: null, slot: null, tried: null, ...(await getSetting<Partial<BriefState>>(BRIEF_KEY)) });
export const saveBriefState = (state: BriefState): Promise<unknown> => setSetting(BRIEF_KEY, state);

const markFor = () => `NEWS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

/** One call with no tools: what these prompts hold was written by strangers. */
async function ask(system: string, maxTokens: number): Promise<string> {
  const { client, model } = await getLLMClient(await resolveBriefingModel());
  const loop = await runToolLoop({
    client, model, maxRounds: 1, temperature: 0.2, maxTokens, activity: ACTIVITY, timeoutMs: TIMEOUT_MS,
    messages: [{ role: 'system', content: system }, { role: 'user', content: 'The JSON object, please.' }],
    execute: async () => 'No tools here. Reply with the JSON object.',
  });
  return loop.reply;
}

async function materialFor(story: NewsStory): Promise<Material> {
  const [article, talk] = await Promise.all([
    readNewsStory(story.source, story.id).catch(() => null),
    topComments(story, COMMENT_CHARS),
  ]);
  const opening = (article?.content || story.summary).replace(/\s+/g, ' ').trim().slice(0, OPENING_CHARS);
  return { key: story.key, title: story.title, sourceLabel: story.sourceLabel, opening, comments: talk.comments, commentCount: talk.count };
}

/** The headlines and the commentary, or null when nothing fit to print came back. */
async function writeBrief(stories: readonly NewsStory[], pulse: Record<string, Pulse>, now: Date, slot: string): Promise<Brief | null> {
  const picked = pickHeadlines(stories, pulse, +now);
  if (!picked.length) return null;
  const material = await Promise.all(picked.map(materialFor));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
  return readBrief(await ask(briefPrompt({ material, today, mark: markFor() }), 2400), material, today, now.toISOString(), slot);
}

/** Read what is over the bar and has not been read. The number judged, or null when there was no answer. */
async function judge(stories: readonly NewsStory[], pulse: Record<string, Pulse>, now: Date): Promise<number | null> {
  const taste = await loadOwnerTaste();
  const topics = topicsOf(taste);
  const [lenses, { anchors }, held] = await Promise.all([loadLenses(now, taste.follow.map((t) => t.word)), loadAnchors(), loadVerdicts()]);
  if (!lenses.length) return 0;
  const named = new Set(correlateStories(stories, anchors, { limit: stories.length }).map((c) => c.story.key));
  // A public-sector story has no votes to rank it by. It goes after the biggest on the
  // other wires: put first, forty of a day's notices left no room for any of those.
  const turn = (s: NewsStory) => (named.has(s.key) ? 2 : isPublicLane(s.source) ? PUBLIC_TURN : significance(pulse[s.key], s.alsoOn.length));
  const due = stories
    // Left out, it is not shown; followed by name, it is already as high as it goes.
    .filter((s) => !held[s.key] && !topics.muted(s) && !topics.followed(s).length && overTheBar(s, pulse[s.key], named.has(s.key), isPublicLane(s.source)))
    .sort((a, b) => turn(b) - turn(a) || b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, JUDGED_AT_ONCE);
  if (!due.length) return 0;
  const calls = Array.from({ length: Math.ceil(due.length / JUDGED_PER_CALL) }, (_, i) => due.slice(i * JUDGED_PER_CALL, (i + 1) * JUDGED_PER_CALL));
  const answers = await Promise.allSettled(calls.map(async (part) =>
    readVerdicts(objectIn(await ask(judgePrompt({ stories: part, lenses, mark: markFor(), fence }), 2400)), part.map((s) => s.key), lenses, now.toISOString())));
  for (const a of answers) if (a.status === 'rejected') console.error('[news] relevance:', a.reason instanceof Error ? a.reason.message : a.reason);
  const verdicts = Object.assign({}, ...answers.map((a) => (a.status === 'fulfilled' ? a.value : null)));
  const read = Object.keys(verdicts).length;
  if (!read) return null;
  await keepVerdicts(verdicts);
  return read;
}

/** Both, side by side: one failing does not lose the other. Throws only when both did. */
export async function readTheNews(now: Date, slot: string, fresh: readonly NewsStory[]): Promise<{ brief: Brief | null; judged: number | null }> {
  const { stories, readings } = await currentWire([], now, fresh);
  const pulse = pulses(stories, readings, +now);
  const [brief, judged] = await Promise.allSettled([writeBrief(stories, pulse, now, slot), judge(stories, pulse, now)]);
  for (const r of [brief, judged]) if (r.status === 'rejected') console.error('[news] the brief:', r.reason instanceof Error ? r.reason.message : r.reason);
  if (brief.status === 'rejected' && judged.status === 'rejected') throw brief.reason;
  return { brief: brief.status === 'fulfilled' ? brief.value : null, judged: judged.status === 'fulfilled' ? judged.value : null };
}
