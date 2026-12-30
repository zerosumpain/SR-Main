/** What a run does at the end of a round. PURE: `settle` gathers the figures, this decides. */
import type { ResearchLimits, ResearchMode } from '../types';

export interface RoundEnd {
  mode: ResearchMode;
  /** Rounds planned so far, this one included. */
  rounds: number;
  limits: ResearchLimits;
  closing: 'stopped' | 'ended' | null;
  /** The date it was to keep looking until has passed. */
  timeUp: boolean;
  pagesFound: number;
  pagesRead: number;
  findings: number;
  /** New findings this round. */
  fresh: number;
  /** Earlier findings whose standing changed this round. */
  moved: number;
  openQuestions: number;
  disputes: number;
  /** Pages found while doubting that nobody has read yet. */
  doubtsUnread: number;
  pagesLeft: number;
  thinkingLeft: number;
  /** What went wrong and matters to the answer, in words. */
  faults: string[];
  hasReport: boolean;
}

export type Verdict =
  | { to: 'next' | 'rest'; why: string; quiet: boolean }
  | { to: 'complete' | 'partial' | 'failed' | 'cancelled'; why: string; quiet: boolean };

/** Fewer new findings than this in a later round, and another is not worth it. */
const LITTLE = 3;

export function decide(e: RoundEnd): Verdict {
  const quiet = e.fresh === 0 && e.moved === 0;
  const over = (why: string): Verdict => {
    if (e.faults.length) return { to: 'partial', why: e.faults.join(' '), quiet };
    if (!e.hasReport) return { to: 'partial', why: 'The findings are here, but no answer was written from them.', quiet };
    return { to: 'complete', why, quiet };
  };
  const nothing =
    e.faults.length ? e.faults.join(' ')
    : e.pagesFound === 0 ? 'None of the sources had anything on this question.'
    : e.pagesRead === 0 ? (e.pagesFound === 1 ? 'The one page found could not be read.' : `None of the ${e.pagesFound} pages found could be read.`)
    : e.pagesRead === 1 ? 'One page was read, but nothing in it answered the question.'
    : `${e.pagesRead} pages were read, but nothing in them answered the question.`;

  // It read what it found and nothing in it answered: that is a result, not a breakdown.
  const without: Verdict = { to: e.pagesRead && !e.faults.length ? 'complete' : 'failed', why: nothing, quiet };

  if (e.closing === 'stopped') return e.findings ? over('Stopped when asked. This is the answer from what was found.') : { to: 'cancelled', why: 'Stopped before anything was found.', quiet };
  if (e.closing === 'ended' || e.timeUp) return e.findings ? over('It has reached its end date.') : without;

  const spent =
    e.rounds >= e.limits.maxRounds ? 'It has had all the rounds it was allowed.'
    : e.pagesLeft <= 0 ? 'It has read as many pages as it was allowed.'
    : e.thinkingLeft <= 0 ? 'It has used its thinking allowance.'
    : null;

  if (e.mode === 'standing') {
    if (spent) return e.findings ? over(spent) : without;
    return { to: 'rest', why: quiet ? 'Nothing new this time' : 'Resting until the next look', quiet };
  }

  if (!e.findings) {
    // One more try with other words and other sources; after that it is an answer in itself.
    return !spent && e.rounds < 2 ? { to: 'next', why: 'Nothing readable yet, so trying other words and sources', quiet } : without;
  }
  if (spent) return over(spent);
  if (e.rounds > 1 && e.fresh < LITTLE && e.moved === 0) return over('Another round added little.');
  if (!e.doubtsUnread && !e.openQuestions && !e.disputes) return over('Nothing worth asking is left open.');
  return { to: 'next', why: e.doubtsUnread ? 'Checking what might say otherwise' : e.disputes ? 'Trying to settle what is in dispute' : 'Filling the gaps', quiet };
}
