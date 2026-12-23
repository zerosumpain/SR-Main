import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
let failure: string | null = null;

vi.mock('$lib/server/extracted-app', () => ({
  getFromExtracted: vi.fn(async (app: string, path: string) => {
    calls.push(`${app}${path}`);
    if (failure) throw new Error(failure);
    return { lead: [{ text: `read ${calls.length}` }] };
  }),
}));

import { answerWithRead, getNativeHealthRead, isMeasure } from './native-health-reads';

const url = (query = '') => new URL(`https://example.com/api/native/health/measures/hrv${query}`);

beforeEach(() => {
  calls.length = 0;
  failure = null;
});

describe('the health reads for the phone', () => {
  it('passes through what SR-Health wrote, unread', async () => {
    expect(await getNativeHealthRead('/api/health/measures/hrv', { fresh: true })).toEqual({ lead: [{ text: 'read 1' }] });
    expect(calls).toEqual(['health/api/health/measures/hrv']);
  });

  it('keeps each for a minute, apart from the others, and fresh=1 skips that', async () => {
    await answerWithRead('/api/health/measures/rhr', url('?fresh=1'), 'No such measure.');
    await answerWithRead('/api/health/measures/rhr', url(), 'No such measure.');
    expect(calls).toHaveLength(1);
    await answerWithRead('/api/health/measures/sleep', url(), 'No such measure.');
    await answerWithRead('/api/health/measures/rhr', url('?fresh=1'), 'No such measure.');
    expect(calls).toEqual(['health/api/health/measures/rhr', 'health/api/health/measures/sleep', 'health/api/health/measures/rhr']);
  });

  it('keeps only so many: the oldest makes way', async () => {
    for (let i = 0; i < 61; i++) await getNativeHealthRead(`/api/trails/activities/${i}/beside`);
    calls.length = 0;
    await getNativeHealthRead('/api/trails/activities/60/beside');
    expect(calls).toHaveLength(0);
    await getNativeHealthRead('/api/trails/activities/0/beside');
    expect(calls).toHaveLength(1);
  });

  it('says there is no such thing, or that Health is not answering', async () => {
    failure = 'health/api/health/measures/mood returned 404';
    const missing = (await answerWithRead('/api/health/measures/mood', url(), 'No such measure.')) as Response;
    expect([missing.status, await missing.json()]).toEqual([404, { error: 'No such measure.' }]);
    failure = 'health down';
    const down = (await answerWithRead('/api/health/measures/mood', url(), 'No such measure.')) as Response;
    expect([down.status, await down.json()]).toEqual([503, { error: 'Health is not answering right now.' }]);
  });

  it('lets a measure be a word and nothing else', () => {
    for (const key of ['hrv', 'vo2max', 'recovery']) expect(isMeasure(key)).toBe(true);
    for (const key of ['', '../hub', 'a/b', 'HRV', 'hrv?x=1', '2max', 'x'.repeat(17)]) expect(isMeasure(key)).toBe(false);
  });
});
