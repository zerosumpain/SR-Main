// src/lib/brain/notes.server.ts
//
// Reading one note for its page, and what he presses on it. Each press goes to
// the same function the note's card calls.

import { and, eq, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamThoughts } from '$lib/db/schema';
import { loadFeedNote } from '$lib/daydream/think/notes.server';
import type { FeedNote } from '$lib/daydream/think/notes';
import { DEFAULT_SUBJECT } from '$lib/daydream/types';
import { getAmbition } from './ambitions.server';
import { NOTE_GONE, notePage, plainWords, pressOf, roundUpPage } from './notes';
import { heldNow, loadRoundUp } from './roundup.server';
import type { NoteOp, NotePage, RoundUpPage } from './types';

export type PressResult = { ok: true; page: NotePage } | { ok: false; reason: string; calendars?: string[] };

/** A note about him. One about anybody else is not there. */
async function hisNote(id: string): Promise<FeedNote | null> {
  const [row] = await db
    .select({ id: daydreamThoughts.id })
    .from(daydreamThoughts)
    .where(and(eq(daydreamThoughts.id, id), eq(daydreamThoughts.subject, DEFAULT_SUBJECT), sql`${daydreamThoughts.kind} like 'think\\_%'`))
    .limit(1);
  return row ? loadFeedNote(id) : null;
}

async function pageOf(n: FeedNote): Promise<NotePage> {
  const a = n.ambitionId ? await getAmbition(n.ambitionId) : null;
  return notePage(n, a ? { id: a.id, words: a.words } : null);
}

export async function loadNotePage(id: string): Promise<NotePage | null> {
  const n = await hisNote(id);
  return n ? pageOf(n) : null;
}

type Pressed = { ok: true } | { ok: false; reason: string; calendars?: string[] };

async function carry(n: FeedNote, op: 'do' | 'undo'): Promise<Pressed> {
  const found = pressOf(n);
  if (op === 'undo' && !found?.press.undo) return { ok: false, reason: 'There is nothing to undo.' };
  if (!found) return { ok: false, reason: 'There is nothing to press on this one.' };
  if (found.via === 'solve') {
    const { runSolution, undoSolution } = await import('$lib/daydream/act/solution.server');
    if (op === 'undo') return undoSolution(n.id);
    const { backlogPorts } = await import('$lib/site-review/backlog-ports.server');
    return runSolution(n.id, backlogPorts);
  }
  const { doIt, undoIt } = await import('$lib/daydream/act/act.server');
  const result = await (op === 'undo' ? undoIt(n.id) : doIt(n.id));
  if (result.ok) return result;
  return { ok: false, reason: result.reason, ...(result.needsCalendar ? { calendars: result.calendars } : {}) };
}

/** `allow` takes a `never` back, and so does any other answer after one: the kind may come again. */
async function rate(id: string, op: 'useful' | 'no' | 'never' | 'allow', was: NotePage['verdict']): Promise<void> {
  const { recordFeedback, unmuteKind } = await import('$lib/daydream/thought-store');
  const { kind } = await recordFeedback(id, op === 'useful' ? 'useful' : op === 'never' ? 'never_kind' : 'not_useful');
  if (was === 'never' && op !== 'never') await unmuteKind(kind);
  if (op !== 'useful') return;
  const { fileGapOnAccept } = await import('$lib/daydream/act/solution.server');
  const { backlogPorts } = await import('$lib/site-review/backlog-ports.server');
  await fileGapOnAccept(id, backlogPorts).catch(() => null);
}

export async function pressNote(id: string, op: NoteOp): Promise<PressResult> {
  const n = await hisNote(id);
  if (!n) return { ok: false, reason: NOTE_GONE };
  if (op === 'do' || op === 'undo') {
    const pressed = await carry(n, op);
    if (!pressed.ok) return { ok: false, reason: plainWords(pressed.reason), ...(pressed.calendars ? { calendars: pressed.calendars } : {}) };
  } else await rate(id, op, (await pageOf(n)).verdict);
  const page = await loadNotePage(id);
  return page ? { ok: true, page } : { ok: false, reason: NOTE_GONE };
}

export async function loadRoundUpPage(now = new Date()): Promise<RoundUpPage> {
  return roundUpPage(...(await Promise.all([loadRoundUp(), heldNow(now)])));
}
