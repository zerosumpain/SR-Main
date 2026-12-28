import { describe, expect, it, vi } from 'vitest';

vi.mock('./claims.server', () => ({ SPEAKS: {}, loadClaims: vi.fn() }));
vi.mock('./facts.server', () => ({ loadFacts: vi.fn() }));
vi.mock('$lib/llm/client', () => ({ getLLMClient: vi.fn() }));
vi.mock('$lib/llm/tool-loop', () => ({ runToolLoop: vi.fn() }));
vi.mock('$lib/home/presence/diary.server', () => ({ READINGS_KEY: 'r', loadDiary: vi.fn(), saveReadings: vi.fn() }));
vi.mock('$lib/home/presence/checked.server', () => ({ CHECKS_KEY: 'c', freshSetting: vi.fn() }));
vi.mock('$lib/home/presence/members', () => ({ listMembers: vi.fn() }));
vi.mock('$lib/server/models/workload-settings', () => ({ resolveHomeCheckModel: vi.fn() }));
vi.mock('$lib/server/models/settings', () => ({ setSetting: vi.fn() }));

const { judge, needs, settle } = await import('./run.server');
const { claimSig } = await import('./ask');
const { NO_CHECKS, saysOf } = await import('$lib/home/presence/checked');
type Claim = import('./ask').Claim;
type Check = import('$lib/home/presence/checked').Check;

const claim = (id: string, text: string): Claim => ({ id, screens: ['patterns'], text });
const check = (c: Claim, x: Partial<Check> = {}): Check => ({ id: c.id, screens: c.screens, text: c.text, verdict: 'ok', why: '', because: null, by: 'jkai', held: false, sig: claimSig(c, 'f'), says: saysOf(c.text), at: '', ...x });
const kept = (...cs: Check[]) => ({ ...NO_CHECKS, items: Object.fromEntries(cs.map((c) => [c.id, c])) });
const A = claim('finding:a', 'Ann runs 5 times a month'), B = claim('finding:b', 'Ann never runs'), W = claim('where:ann', 'Ann is home');
const FACTS = [{ text: 'Ann hurt her knee', told: true }];
const run = (claims: Claim[], was: typeof NO_CHECKS, ask: (s: string, u: string) => Promise<Array<Record<string, unknown>>>, onError = vi.fn()) =>
  judge(claims, was, { facts: FACTS, factSig: 'f', now: new Date(0), system: 's', second: '2', more: () => true, ask, onError });

describe('what is asked', () => {
  it('is only what is new or has changed', async () => {
    const ask = vi.fn(async () => []);
    expect((await run([A, B], kept(check(A)), ask)).size).toBe(1);
    expect(ask.mock.calls[0]).toEqual(['s', expect.stringMatching(/C1\. Ann runs[^]*for these numbers only: 2\.$/)]);
    ask.mockClear();
    await run([A], kept(check(A)), ask);
    expect(ask).not.toHaveBeenCalled();
  });
  it('is never what he has ruled on, until it says something else', () => {
    const mine = check(A, { by: 'john', sig: 'old' });
    expect(needs({ ...A, text: 'Ann runs 9 times a month' }, mine, 'f')).toBe(false);
    expect(needs({ ...A, text: 'Ann swims 5 times a month' }, mine, 'f')).toBe(true);
  });
});

describe('what comes back', () => {
  it('keeps what was not mentioned as fine, and holds what his word shows is wrong', async () => {
    const got = await run([A, W], NO_CHECKS, async (s) => (s === '2' ? [{ n: 1, stands: true }] : [{ n: 'C1', verdict: 'wrong', why: 'Her knee.', against: 'F1' }]));
    expect(got.get(A.id)).toMatchObject({ verdict: 'wrong', held: true, because: 'Ann hurt her knee' });
    expect(got.get(W.id)).toMatchObject({ verdict: 'ok', held: false });
  });
  it('hides neither of two lines that are each wrong because of the other', async () => {
    const got = await run([A, B], NO_CHECKS, async (s) => (s === '2' ? [{ n: 1, stands: true }, { n: 2, stands: true }] : [{ n: 1, verdict: 'wrong', why: 'x', against: 'C2' }, { n: 2, verdict: 'wrong', why: 'x', against: 'C1' }]));
    expect([...got.values()].filter((c) => c.held)).toEqual([]);
  });
  it('drops an objection that does not stand up, and one not looked at again is left for next time', async () => {
    const got = await run([A, B, W], NO_CHECKS, async (s) => (s === '2' ? [{ n: 1, stands: false }] : [{ n: 1, verdict: 'wrong', why: 'x', against: 'F1' }, { n: 2, verdict: 'doubt', why: 'y' }]));
    expect(got.get(A.id)).toMatchObject({ verdict: 'ok', why: '', held: false });
    expect([got.has(B.id), got.has(W.id)]).toEqual([false, true]);
  });
  it('answers nothing when the model does not, so it is asked again', async () => {
    const onError = vi.fn();
    expect((await run([A], NO_CHECKS, async () => { throw new Error('down'); }, onError)).size).toBe(0);
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe('what is kept', () => {
  it('drops a line the pages no longer say, unless its source is down', () => {
    const was = kept(check(A), check(W));
    expect(Object.keys(settle([], was, new Map(), []))).toEqual([]);
    expect(Object.keys(settle([], was, new Map(), ['where']))).toEqual([W.id]);
  });
  it('lets his word stand over an answer that was on its way', () => {
    const items = settle([A], kept(check(A, { by: 'john', verdict: 'ok' })), new Map([[A.id, check(A, { verdict: 'wrong', held: true })]]), []);
    expect(items[A.id]).toMatchObject({ by: 'john', held: false });
  });
});
