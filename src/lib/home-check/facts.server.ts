// src/lib/home-check/facts.server.ts
//
// What jkai knows that bears on the home screens: first what he has said, then
// what it has noted about the household. OWNER ONLY.

import { and, desc, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamCalendarExclusions, jkaiMemories } from '$lib/db/schema';
import { retrieveMemories } from '$lib/jkai/memory/retrieve.server';
import type { Fact } from './ask';

const TOLD_MAX = 50;
const NOTED_MAX = 25;
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 360);

/** What a note has to be about to bear on where the family is and what the house does. */
const HOME = /\b(school|college|lessons?|clubs?|calendar|diary|holidays?|half[- ]term|trips?|off work|works? (?:at|from|in)|commut\w+|at home|lives?|sensors?|echo|alexa)\b/i;
/** jkai's own workings, and the places page's lines back again. */
const NOT_HOME = /\b(workflows?|tool|prefers|prompt)\b|a place \w+ visits:/i;
export const bears = (text: string, names: readonly string[]) => !NOT_HOME.test(text) && (HOME.test(text) || names.some((n) => text.toLowerCase().includes(n.toLowerCase())));

/** `names`: everybody else at home. Beyond what he has said, only notes about them, or about the life of the house. */
export async function loadFacts(names: readonly string[]): Promise<Fact[]> {
  const p = jkaiMemories.provenance, notes = daydreamCalendarExclusions;
  const [told, calendar, noted] = await Promise.all([
    db.select({ content: jkaiMemories.content }).from(jkaiMemories).where(and(
      isNull(jkaiMemories.supersededBy),
      // "A place John visits" is a program's line filed as his: the places page has them.
      sql`coalesce(${p}->>'origin', '') <> 'daydream-place'`,
      sql`(${p}->>'validUntil' is null or (${p}->>'validUntil')::timestamptz > now())`,
      or(sql`${p}->>'assertion' = 'stated'`, sql`${p}->>'pinned' = 'true'`, sql`${jkaiMemories.content} like '%John says%'`),
    )).orderBy(desc(jkaiMemories.updatedAt)).limit(TOLD_MAX),
    // What he wrote against a calendar entry, whether or not it hides it.
    db.select({ title: notes.title, reason: notes.reason }).from(notes).where(and(isNotNull(notes.reason), isNotNull(notes.title), sql`trim(${notes.reason}) <> ''`)).orderBy(desc(notes.updatedAt)).limit(20).catch(() => []),
    retrieveMemories(`${names.join(' ')} home school college work calendar holiday trip club family`, undefined, 100).catch(() => []),
  ]);
  const facts: Fact[] = [], seen = new Set<string>();
  const add = (s: string, isTold: boolean) => { const text = tidy(s); if (text && !seen.has(text)) { seen.add(text); facts.push({ text, told: isTold }); } };
  for (const r of told) add(r.content, true);
  for (const c of calendar) add(`On the calendar entry "${c.title}": ${c.reason}`, true);
  for (const r of noted.filter((x) => bears(x.content, names)).slice(0, NOTED_MAX)) add(r.content, false);
  return facts;
}
