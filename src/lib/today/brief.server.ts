// src/lib/today/brief.server.ts
//
// Making the day's brief (`brief.ts` has the rules), keeping it, and saying what
// has become of it since. OWNER ONLY: his email, diary, papers and notes are all in
// the one prompt, which goes to daydream's own model and nowhere else.
//
// Kept in one `app_settings` row, read straight from the table: `getSetting` caches
// per process, the worker writes this and the web process reads it.

import { eq } from 'drizzle-orm';
import { linesOf } from '$lib/brain/ambitions';
import { activeNow } from '$lib/brain/ambitions.server';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { getLLMClient } from '$lib/llm/client';
import { runToolLoop } from '$lib/llm/tool-loop';
import { getJkaiIdentity } from '$lib/jkai/identity-client';
import { buildBriefingContext } from '$lib/briefing/context.server';
import { familyCalendar } from '$lib/daydream/family-calendar.server';
import { isLeft } from '$lib/daydream/proposals/proposal';
import { loadFeedNote, loadFeedNotes } from '$lib/daydream/think/notes.server';
import type { FeedNote } from '$lib/daydream/think/notes';
import { buildProfileLines } from '$lib/daydream/think/profile';
import { loadKindVotes } from '$lib/daydream/thought-store';
import { errMsg } from '$lib/daydream/types';
import { ALL, askFor, beforeOf, cameOf, contextOf, headlineFor, noteAnswers, plainMatters, readBriefs, readSaid, tableOf, withBrief, TABLE_MAX, type Brief, type Came, type Card, type Standing } from './brief';
import { londonDay } from './needs-state';
import type { NeedsList, WaitingAnswer } from './waiting';
import { loadNeeds } from './waiting.server';

export const BRIEF_KEY = 'daydream.brief';
const ASK_TIMEOUT_MS = 120_000;
const NOTE_DAYS = 5;

type Model = Parameters<typeof getLLMClient>[0];

export async function loadBriefs(): Promise<Brief[]> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, BRIEF_KEY)).limit(1);
  return readBriefs(row?.value);
}

export async function saveBrief(b: Brief): Promise<void> {
  const value = { days: withBrief(await loadBriefs(), b) };
  await db.insert(appSettings).values({ key: BRIEF_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

const EMPTY: NeedsList = { count: 0, items: [], moreIdeas: 0, missing: [ALL], coming: [], changed: [] };

function standingOf(needs: NeedsList, notes: readonly FeedNote[]): Standing {
  return { open: new Set(needs.items.map((i) => i.id)), later: new Set((needs.putOff ?? []).map((i) => i.id)), notes: new Map(notes.map((n) => [n.id, n])), missing: needs.missing };
}

interface Gathered {
  table: Card[];
  context: Card[];
  before: Brief['before'];
  missing: string[];
  /** What he is working towards, as lines for the model. */
  ambitions?: string;
}

/** Everything on the table this morning. Each source fails on its own, and is named when it does. */
async function gather(now: Date, days: readonly Brief[]): Promise<Gathered> {
  const missing: string[] = [];
  const read = <T>(what: string, p: Promise<T>, none: T): Promise<T> =>
    p.catch((err) => {
      console.error(`[brief] ${what} not read:`, errMsg(err));
      missing.push(what);
      return none;
    });
  const [needs, notes, votes, diary, trips] = await Promise.all([
    loadNeeds({ now }).catch((err) => {
      console.error('[brief] the needs list not read:', errMsg(err));
      return EMPTY;
    }),
    read('what daydream noticed', loadFeedNotes({ days: NOTE_DAYS, now }), []),
    loadKindVotes(now).catch(() => new Map<string, { yes: number; no: number }>()),
    read('the family calendar', familyCalendar(), []),
    read('your trips', buildBriefingContext(now), null),
  ]);
  const earlier = days.filter((d) => d.day < londonDay(now));
  const context = contextOf({ diary, coming: needs.coming, trip: trips?.trip ?? trips?.nextTrip ?? null, now });
  const aims = await activeNow();
  return {
    table: tableOf({ needs: needs.items, notes: notes.filter((n) => !isLeft(n.thinking)), earlier, votes: Object.fromEntries(votes), now, aims }), context, ambitions: linesOf(aims),
    before: beforeOf(earlier[0] ?? null, standingOf(needs, notes)), missing: [...needs.missing, ...missing],
  };
}

export interface Made {
  brief: Brief;
  tokens: { prompt: number; completion: number };
}

/** Make today's. `model: null` leaves the judging out, and the top of the table goes in its own words. */
export async function makeBrief(opts: { now: Date; model: Model | null }): Promise<Made> {
  const { now } = opts;
  const g = await gather(now, await loadBriefs());
  const tokens = { prompt: 0, completion: 0 };
  const table = g.table.slice(0, TABLE_MAX);
  const [profile, identity] = opts.model ? await Promise.all([buildProfileLines(now).catch(() => []), getJkaiIdentity('briefing')]) : [[], null];
  // Nothing on the wire can guess the mark, so nothing in an email can close the fence.
  const asked = askFor({ table, context: g.context, profile, identity: identity?.text, ambitions: g.ambitions, before: g.before, now, mark: `CARDS-${crypto.randomUUID().slice(0, 8).toUpperCase()}` });
  let said: ReturnType<typeof readSaid> = null;
  if (opts.model && table.length) {
    try {
      const { client, model } = await getLLMClient(opts.model);
      const loop = await runToolLoop({
        // No tools: part of what it reads was written by strangers.
        client, model, maxRounds: 1, temperature: 0.2, maxTokens: 3000, activity: 'daydream', timeoutMs: ASK_TIMEOUT_MS,
        messages: [{ role: 'system', content: asked.prompt }, { role: 'user', content: 'The JSON object, please.' }],
        execute: async () => 'No tools here. Reply with the JSON object.',
      });
      Object.assign(tokens, { prompt: loop.usage.prompt, completion: loop.usage.completion });
      said = readSaid(loop.reply, asked, now);
      // Every one of them thrown out is not a quiet day.
      if (said && !said.matters.length && said.refused.length) {
        console.error('[brief] nothing it wrote stood up:', said.refused.join(' | '));
        said = null;
      }
    } catch (err) {
      console.error('[brief] the model did not answer:', errMsg(err));
    }
  }
  const matters = said ? said.matters : plainMatters(g.table, now);
  const picked = new Set(matters.flatMap((m) => m.cards));
  return {
    tokens,
    brief: {
      day: londonDay(now), at: now.toISOString(), headline: headlineFor(said?.headline ?? '', matters, said ? asked : null, now), matters, before: g.before, missing: g.missing,
      written: said || (!table.length && opts.model) ? 'jkai' : 'code', refused: said?.refused ?? [],
      weighed: g.table.slice(0, TABLE_MAX + 14).map((c, i) => ({
        id: c.id, title: c.title, from: c.from, href: c.href, score: c.score, points: c.points,
        came: picked.has(c.id) ? 'picked' : said && i < TABLE_MAX ? 'passed' : 'unread', why: said?.passed.get(c.id) ?? null,
      })),
    },
  };
}

/** Today's for the morning message: the one made earlier, or one made now without a model. Writes nothing. */
export async function briefForMessage(now = new Date()): Promise<Brief> {
  const kept = (await loadBriefs()).find((b) => b.day === londonDay(now));
  return kept ?? (await makeBrief({ now, model: null })).brief;
}

/** A day's brief and how its matters stand, for the report. Null when none was kept for it. */
export async function dayBrief(day: string, now = new Date()): Promise<{ brief: Brief; now: Record<string, MatterNow> } | null> {
  const brief = (await loadBriefs()).find((b) => b.day === day);
  return brief ? { brief, now: await mattersNow(brief, now) } : null;
}

export interface MatterNow {
  came: Came;
  answers: WaitingAnswer[];
  /** What the answer is to, when the item says (`WaitingItem.version`). */
  version: string | null;
}

/** How each stands this minute, and what can still be done about it. */
export async function mattersNow(b: Pick<Brief, 'matters'>, now = new Date()): Promise<Record<string, MatterNow>> {
  if (!b.matters.length) return {};
  const ids = b.matters.flatMap((m) => /^(?:note|joined):(.+)$/.exec(m.id)?.[1] ?? []);
  const [needs, found] = await Promise.all([loadNeeds({ now }).catch(() => EMPTY), Promise.all(ids.map((id) => loadFeedNote(id).catch(() => null)))]);
  const standing = standingOf(needs, found.filter((n): n is FeedNote => !!n));
  return Object.fromEntries(b.matters.map((m): [string, MatterNow] => {
    const came = cameOf(m.id, standing);
    const item = needs.items.find((i) => i.id === m.id);
    // An answer that wants words is given where there is a box for them.
    const answers = came !== 'open' ? [] : item ? item.answers.filter((a) => a.text === undefined && !a.faceId) : m.id.startsWith('note:') ? noteAnswers(m.title, m.id.slice(5)) : [];
    return [m.id, { came, answers, version: item?.version ?? null }];
  }));
}
