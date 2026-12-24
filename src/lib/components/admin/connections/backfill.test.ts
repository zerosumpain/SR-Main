import { describe, expect, it } from 'vitest';
import { isRunning, sayBackfill, type BackfillJob } from './backfill';

const job = (over: Partial<BackfillJob> = {}): BackfillJob => ({
  id: 'j', status: 'success', recordsSynced: 280, currentStep: null, startedAt: 1791109298, finishedAt: 1791109324, errorMessage: null, ...over,
});

describe('the last Whoop backfill, in words', () => {
  it('says when it finished and what it brought', () => {
    expect(sayBackfill(job())).toBe('The last one finished on 4 Oct 2026, with 280 records.');
    expect(sayBackfill(job({ recordsSynced: 1 }))).toContain('1 record.');
  });

  it('cuts a failed query down to something readable', () => {
    const said = sayBackfill(job({ status: 'error', errorMessage: 'Failed query: '.padEnd(40_000, 'x') }));
    expect(said).toMatch(/^The last one failed on 4 Oct 2026, after 280 records: Failed query/);
    expect(said.length).toBeLessThan(320);
    expect(sayBackfill(job({ status: 'error' }))).toBe('The last one failed on 4 Oct 2026, after 280 records.');
  });

  it('knows one that is still going', () => {
    expect(isRunning(job({ status: 'queued' }))).toBe(true);
    expect(sayBackfill(job({ status: 'running', finishedAt: null }))).toBe('Fetching now: 280 records so far.');
    expect(isRunning(job())).toBe(false);
    expect(isRunning(null)).toBe(false);
  });
});
