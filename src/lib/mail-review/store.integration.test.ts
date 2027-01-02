/**
 * The review's store against Postgres. Excluded from the merge gate. Run:
 *   npx vitest run src/lib/mail-review/store.integration.test.ts
 * It refuses to run over a review that is already there.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newRun, newSearch, type Finding, type Signal } from './review';
import { clearReview, keepBatch, keepFindings, keepNow, keepSearch, loadBrands, loadFindings, loadNow, loadRun, loadSignals, loadWritten, startRun, updateFinding, updateRun } from './store.server';

const run = () => newRun('itest', [{ id: 1, email: 'me@x.example' }], new Date());
const signal = (id: string, day: string): Signal => ({ id, n: 0, a: 0, day, type: 'service', about: 'me', who: 'Gridwise', what: 'Bill', feeling: null, quote: null, amount: null, sensitive: 'none' });
let clean = false;

beforeAll(async () => {
  if (await loadRun()) throw new Error('A review is in this database. Not touching it.');
  clean = true;
});
afterAll(async () => { if (clean) await clearReview(); });

describe('the store', () => {
  it('does not start over one that is going', async () => {
    expect(await startRun(run())).toBe(true);
    expect(await startRun(run())).toBe(false);
  });

  it('keeps a batch once, with the place it got to', async () => {
    const at = { a: 0, lane: 'mail' as const, month: '2021-01', ids: ['a', 'b'], done: 0 };
    await updateRun('itest', (r) => { r.phase = 'reading'; r.at = at; });
    const batch = { signals: [signal('a', '2021-01-02'), signal('b', '2020-12-31')], brands: [{ domain: 'r.example', name: 'R' }] };
    const keep = () => keepBatch('itest', at, batch, (r) => { r.at.done = 2; r.read += 2; });
    await Promise.all([keep(), keep()]);
    expect(await loadRun()).toMatchObject({ read: 2, at: { done: 2 } });
    expect(await loadSignals()).toHaveLength(2);
    expect(await loadBrands()).toEqual({ 'r.example': { name: 'R', n: 1 } });
  });

  it('keeps a step of a search once, and none after it is stopped', async () => {
    const s = newSearch('s1', 'villas');
    await updateRun('itest', (r) => { r.search = s; });
    const keep = () => keepSearch('itest', s, { signals: [signal('old', '2012-01-02')], findings: [{ id: 'fs', state: 'no' } as Finding] }, (_r, x) => { x.done += 1; });
    await Promise.all([keep(), keep()]);
    expect((await loadRun())!.search).toMatchObject({ done: 1 });
    expect(await loadSignals()).toHaveLength(3);
    await updateRun('itest', (r) => { r.search = null; });
    await keepSearch('itest', s, { signals: [signal('late', '2012-01-02')] }, () => {});
    expect(await loadSignals()).toHaveLength(3);
  });

  it('keeps an answer he has given, and leaves nothing when cleared', async () => {
    const f = { id: 'f1', state: 'waiting' } as Finding;
    await updateRun('itest', (r) => { r.phase = 'finding'; });
    await keepFindings('itest', { theme: 0, part: 0 }, [f], { g: 3 }, (r) => { r.find.part = 1; });
    await updateFinding('f1', (x) => { x.state = 'no'; });
    await keepFindings('itest', { theme: 0, part: 1 }, [f, { ...f, id: 'f2' }], { h: 1 }, () => {});
    expect((await loadFindings()).map((x) => [x.id, x.state])).toEqual([['fs', 'no'], ['f1', 'no'], ['f2', 'waiting']]);
    expect(await loadWritten()).toEqual({ g: 3, h: 1 });
    await keepNow('itest', { at: '', doing: 'x', asked: 0, answered: 0, latest: [] });
    await clearReview();
    await keepNow('itest', { at: '', doing: 'x', asked: 0, answered: 0, latest: [] });
    expect(await loadNow()).toBeNull();
    expect([await loadRun(), await loadFindings(), await loadSignals()]).toEqual([null, [], []]);
  });
});
