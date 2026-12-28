// Where today's game is kept, and who is told: one `app_settings` row
// (`games.daily`), as the family's game ideas are (`suggestions.server`) and
// for the same reasons. Writes are read-modify-write on that row, so every
// one waits its turn here; production is one web process.

import { error } from '@sveltejs/kit';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { pushToEmails } from '$lib/server/push-devices';
import type { PushMessage } from '$lib/server/apns';
import { gamePlayers, playerFor } from './players.server';
import { GameError } from './tap-duel';
import { forget, guess, londonDay, nudge, parseBook, toWire, vote, type DailyBook, type DailyWire } from './daily';
import type { GameCaller } from './api.server';

export const DAILY_KEY = 'games.daily';

let queue: Promise<unknown> = Promise.resolve();

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}

async function read(): Promise<DailyBook> {
  // A copy: the settings cache hands back its own object, and a refused move must not change it.
  return parseBook(structuredClone(await getSetting<unknown>(DAILY_KEY)));
}

/** `GET`: today, as this person may see it. Dealing the day writes it, so everybody gets the same one. */
export async function dailyFor(caller: GameCaller, now = Date.now()): Promise<DailyWire> {
  const [me, people] = await Promise.all([playerFor(caller.email), gamePlayers()]);
  return serial(async () => {
    const book = await read();
    const dealt = book.days.some((d) => d.date === londonDay(now));
    const wire = toWire(book, me, people, now, Math.random);
    if (!dealt) await setSetting(DAILY_KEY, book);
    return wire;
  });
}

/** `POST`: `{ date, action: 'guess', word }` or `{ date, action: 'vote', for }`. */
export async function playDaily(
  caller: GameCaller,
  body: Record<string, unknown>,
  now = Date.now(),
  push = pushToEmails,
): Promise<DailyWire> {
  const [me, people] = await Promise.all([playerFor(caller.email), gamePlayers()]);
  const { wire, tell } = await serial(async () => {
    const book = await read();
    let ids: string[] = [];
    try {
      if (body.action === 'guess') {
        if (guess(book, me.id, { date: body.date, word: body.word }, now, Math.random)) ids = nudge(book, me.id, now);
      } else if (body.action === 'vote') {
        vote(book, me.id, { date: body.date, for: body.for }, new Set([...people.map((p) => p.id), me.id]), now, Math.random);
      } else error(400, 'Send a guess or an answer.');
    } catch (err) {
      if (err instanceof GameError) error(err.status, err.message);
      throw err;
    }
    await setSetting(DAILY_KEY, book);
    return { wire: toWire(book, me, people, now, Math.random), tell: ids };
  });
  const emails = people.filter((p) => tell.includes(p.id)).map((p) => p.email);
  if (emails.length) {
    void push(emails, nudgeMessage(me.name, wire.date)).catch((err) =>
      console.error('[games] daily nudge failed', (err as Error).message),
    );
  }
  return wire;
}

/** Says who played, never how they did. PURE. */
export function nudgeMessage(name: string, date: string): PushMessage {
  return {
    title: `${name} has done today’s word`,
    body: 'Two minutes, whenever you like. Tap to play.',
    category: 'game',
    threadId: 'game',
    level: 'passive',
    tier: 'normal',
    collapseId: `daily-${date}`,
    userInfo: { category: 'game', kind: 'daily' },
    ttlSeconds: 6 * 3600,
  };
}

/** An erased person's plays, and the answers that named them, out of the book. */
export async function forgetDaily(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await serial(async () => setSetting(DAILY_KEY, forget(await read(), ids)));
}
