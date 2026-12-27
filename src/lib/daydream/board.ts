// src/lib/daydream/board.ts
//
// What a note says as a tile on the front page. PURE and client-safe.

import { feedWaiting } from './think/lead';
import type { FeedNote } from './think/notes';
import { WAITING_LABEL } from './think/relevance';

export type TileShape = 'proposal' | 'thinking' | 'leave' | 'lead';

export interface Tile {
  shape: TileShape;
  /** What kind of tile it is, in a word or two. */
  label: string;
  text: string;
  /** What it is worth, what it asks of him, and by when. */
  facts: Array<{ k: string; v: string }>;
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
export const dayWords = (day: string): string => DAY.format(new Date(`${day}T12:00:00Z`));

export function shapeOf(n: Pick<FeedNote, 'thinking'>): TileShape {
  const s = n.thinking?.state;
  return s === 'ready' ? 'proposal' : s === 'asked' || s === 'thinking' ? 'thinking' : s === 'leave' ? 'leave' : 'lead';
}

export function tileOf(n: Pick<FeedNote, 'thinking' | 'summary' | 'next' | 'stage' | 'bucket' | 'commission' | 'stale' | 'living'>): Tile {
  const shape = shapeOf(n);
  const p = n.thinking?.proposal;
  if (shape === 'proposal' && p) {
    const facts = [{ k: 'Worth', v: p.gain }, { k: 'Asks of you', v: p.effort }, { k: 'By', v: p.by ? dayWords(p.by) : '' }].filter((f) => f.v);
    return { shape, label: 'Proposal', text: p.recommendation, facts };
  }
  const first = (n.summary || n.next || '').split(/\n{2,}/)[0];
  if (shape === 'thinking') return { shape, label: n.thinking!.state === 'asked' ? 'Next to be thought through' : 'Being thought through', text: n.thinking!.question || first, facts: [] };
  if (shape === 'leave') return { shape, label: 'Thought through: leave it', text: n.thinking!.why, facts: [] };
  const waits = feedWaiting(n);
  return { shape, label: waits ? WAITING_LABEL[waits] : n.stale ? 'Probably past its date' : n.living ? 'This week' : 'Spotted', text: first, facts: [] };
}

/** How far the thinking has got: "2 of 6", and what it is at. */
export function progressOf(n: Pick<FeedNote, 'thinking'>): { done: number; of: number; at: string | null } {
  const steps = n.thinking?.steps ?? [];
  return { done: steps.filter((s) => s.status === 'done').length, of: steps.length, at: steps.find((s) => s.status === 'doing')?.title ?? null };
}

/** The step a tile offers to hand to jkai: the first that is jkai's and has not been handed over. */
export function nextStep(n: Pick<FeedNote, 'thinking'>): { index: number; text: string } | null {
  const steps = n.thinking?.state === 'ready' && n.thinking.threadId ? (n.thinking.proposal?.steps ?? []) : [];
  const index = steps.findIndex((s) => s.who === 'jkai' && !s.takenAt);
  return index < 0 ? null : { index, text: steps[index].text };
}
