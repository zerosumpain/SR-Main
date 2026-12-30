import { describe, expect, it } from 'vitest';
import { badLink, driveRef, plainWords, sites, timeWords, wayWords, whenWords } from '$lib/research/words/board';

const now = Date.parse('2026-12-30T12:00:00Z');
const before = (ms: number) => new Date(now - ms).toISOString();

describe('the board', () => {
  it('says when in plain words', () => {
    expect(whenWords(before(20_000), now)).toBe('just now');
    expect(whenWords(before(60_000), now)).toBe('1 minute ago');
    expect(whenWords(before(2 * 3_600_000), now)).toBe('2 hours ago');
    expect(whenWords('2026-12-29T09:00:00Z', now)).toBe('Tuesday');
    expect(whenWords('2026-11-12T09:00:00Z', now)).toBe('12 November');
    expect(whenWords('2025-11-12T09:00:00Z', now)).toBe('12 November 2025');
  });

  it('quotes a measured time only when there is one', () => {
    expect(timeWords({ p50Ms: 50_000, n: 3 }, 90_000)).toBe('About 50 seconds, measured over 3 runs');
    expect(timeWords({ p50Ms: null, n: 0 }, 120_000)).toBe('Under 2 minutes');
    expect(timeWords(undefined, null)).toBe('No fixed time');
  });

  it('names the way a run was made', () => {
    expect(wayWords({ engine: 'steps', mode: 'standing', depth: 'investigation', kind: 'policy' })).toBe('Keeps looking, policy watch');
    expect(wayWords({ engine: 'classic', mode: 'once', depth: 'instant', kind: 'knowledge' })).toBe('Quick answer');
  });

  it('takes the marks out of a summary', () => {
    expect(plainWords('*Unsourced.* Lit all the way [2], mostly [1, 3].')).toBe('Unsourced. Lit all the way, mostly.');
  });

  it('reads pasted links, sites and Drive files', () => {
    expect(badLink(['https://example.org/a', 'example.org'])).toBe('example.org');
    expect(badLink(['https://example.org/a'])).toBeNull();
    expect(sites('gov.uk, ons.gov.uk\n\nexample.org')).toEqual(['gov.uk', 'ons.gov.uk', 'example.org']);
    expect(driveRef('https://example.org/drive?file=abc%2D1&space=x')).toEqual({ id: 'abc-1' });
    expect(driveRef('/drive/Notes/plan.pdf')).toEqual({ path: 'Notes/plan.pdf' });
  });
});
