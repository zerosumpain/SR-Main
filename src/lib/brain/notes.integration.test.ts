/**
 * One note's page against Postgres: read, pressed, taken back, and one that is
 * not there or not about him.
 *
 * Excluded from the ordinary merge gate with the other integration tests. Run:
 *   npx vitest run src/lib/brain/notes.integration.test.ts
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';

vi.mock('$env/dynamic/private', () => ({ env: process.env }));

import { db } from '$lib/db';
import { daydreamThoughts, jkaiAmbition } from '$lib/db/schema';
import { storeSolve } from '$lib/daydream/act/solution';
import { loadTrackers, TRACKERS_KEY } from '$lib/daydream/act/track.server';
import { AUTONOMY_KEY } from '$lib/daydream/act/autonomy.server';
import { deleteSetting, getSetting, setSetting } from '$lib/server/models/settings';
import { oneAtATime } from './alone.fixture';
import { sayAmbition } from './ambitions.server';
import { loadNotePage, pressNote } from './notes.server';

const TAG = 'itest-notes';
const ID = `${TAG}-piano`;
const OTHERS = `${TAG}-not-his`;

const clear = async () => {
  await db.delete(daydreamThoughts).where(like(daydreamThoughts.id, `${TAG}%`));
  await db.delete(jkaiAmbition).where(like(jkaiAmbition.words, `%(${TAG})`));
};

await clear();
await oneAtATime();
/** The presses keep a tracker and a tally in settings: both are put back as they were. */
const kept = await Promise.all([TRACKERS_KEY, AUTONOMY_KEY].map(async (key) => [key, await getSetting(key)] as const));
afterAll(async () => {
  await clear();
  for (const [key, value] of kept) await (value === null ? deleteSetting(key) : setSetting(key, value));
});

const note = (id: string, over: Partial<typeof daydreamThoughts.$inferInsert> = {}) => ({
  id,
  kind: 'think_suggest',
  title: 'A short practice every day',
  explanation: 'What it read.',
  narrative: 'You played on two days last week.\n\nNext: Practise for twenty minutes a day.',
  dedupeKey: id,
  proposedActions: [storeSolve({ kind: 'track', metric: 'mindful', goal: 'at_least', target: 20, days: 7, label: 'Practise the piano 20 minutes a day' })],
  ...over,
});

beforeEach(async () => {
  await clear();
  await setSetting(TRACKERS_KEY, []);
});

describe('a note’s page', () => {
  it('is read, pressed and taken back', async () => {
    const aim = await sayAmbition(`Play a whole piece (${TAG})`);
    await db.insert(daydreamThoughts).values(note(ID, { ambitionId: aim.id }));
    const page = (await loadNotePage(ID))!;
    expect(page).toMatchObject({ id: ID, ambition: { id: aim.id, words: aim.words }, text: 'You played on two days last week.', verdict: null, press: { done: null, undo: false } });

    const done = await pressNote(ID, 'do');
    expect(done).toMatchObject({ ok: true, page: { verdict: 'useful', press: { undo: true } } });
    expect(done.ok && done.page.press?.done).toMatch(/^Tracking until /);

    const back = await pressNote(ID, 'undo');
    expect(back).toMatchObject({ ok: true, page: { press: { done: null, undo: false } } });
    expect((await loadTrackers()).map((t) => !!t.stoppedAt)).toEqual([true]);
    expect(await pressNote(ID, 'undo')).toEqual({ ok: false, reason: 'There is nothing to undo.' });
  });

  it('keeps what he said of it', async () => {
    await db.insert(daydreamThoughts).values(note(ID));
    expect(await pressNote(ID, 'no')).toMatchObject({ ok: true, page: { verdict: 'no', press: null } });
    const [row] = await db.select({ feedback: daydreamThoughts.feedback }).from(daydreamThoughts).where(eq(daydreamThoughts.id, ID));
    expect(row.feedback).toBe('not_useful');
  });

  it('is not there for a wrong id, or for a note about anybody else', async () => {
    await db.insert(daydreamThoughts).values(note(OTHERS, { subject: 'someone-else' }));
    for (const id of [`${TAG}-none`, OTHERS]) {
      expect(await loadNotePage(id)).toBeNull();
      expect(await pressNote(id, 'useful')).toEqual({ ok: false, reason: 'That note is not there.' });
    }
  });
});
