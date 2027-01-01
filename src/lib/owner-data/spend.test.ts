import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerLine } from './ledger';

const line = (id: string, merchant: string, amountMinor: number): LedgerLine =>
  ({ id, sourceNoteId: `truelayer:${id}`, merchant, amountMinor, currency: 'GBP', day: '2026-12-20', source: 'bank', role: 'charge', pairedWith: [] }) as unknown as LedgerLine;
const h = vi.hoisted(() => ({ latest: '2026-12-21' }));
vi.mock('./ledger.server', () => ({
  loadLedger: async () => [line('a', 'Synthetic Foods', 1250), line('b', 'Example Fuel', 4000)],
  latestLedgerDays: async () => ({ bank: h.latest, paypal: null }),
}));
const post = vi.hoisted(() => vi.fn());
vi.mock('$lib/server/extracted-app', () => ({ postToExtracted: post }));
import { askPlan, askSpend, markPlan, spendTool } from './spend.server';

const now = new Date('2026-12-22T10:00:00Z');

describe('spend_ledger, answered by SR-Spend', () => {
  it('passes on the question as it was asked, and gives back the words and the page', async () => {
    post.mockResolvedValueOnce({ text: 'Spent: £80.00', path: '/projects/spend/explore?days=30' });
    expect(await askSpend({ about: 'groceries', period: 'last_month', shop: 'x', category: '' }, now)).toEqual({ text: 'Spent: £80.00', url: '/projects/spend/explore?days=30' });
    expect(post).toHaveBeenCalledWith('spend', '/projects/spend/api/ask', { about: 'groceries', period: 'last_month', shop: 'x' }, expect.anything());
  });
  it('hands back its complaint about a bad question, and never a link to anywhere else', async () => {
    post.mockResolvedValueOnce({ error: 'view must be one of summary, payments' });
    expect((await askSpend({ view: 'x' }, now)).text).toContain('view must be one of');
    post.mockResolvedValueOnce({ text: 'ok', path: 'https://evil.example' });
    expect((await askSpend({}, now)).url).toBeNull();
  });
});

describe('spend_ledger, asked by a workflow step', () => {
  it('gives the figures and the payments beside the words, and waits longer for a fresh read', async () => {
    const rows = [{ day: '2026-12-22', payee: 'Synthetic Foods', category: 'Groceries', pounds: 12.5, what: null, paidFrom: 'Card' }];
    post.mockResolvedValueOnce({ text: 'Spent: £12.50', path: '/projects/spend/explore', totalMinor: 1250, count: 1, rows, upToDate: true });
    expect(await askSpend({ period: 'today', fresh: true, rows: true }, now)).toEqual({ text: 'Spent: £12.50', url: '/projects/spend/explore', total: 12.5, count: 1, rows, upToDate: true });
    expect(post).toHaveBeenLastCalledWith('spend', '/projects/spend/api/ask', { period: 'today', fresh: true, rows: true }, { timeoutMs: 60_000 });
  });

  it('fails rather than pass off the older record, which has no cards', async () => {
    post.mockRejectedValueOnce(new Error('down'));
    await expect(askSpend({ period: 'today', rows: true }, now)).rejects.toThrow('did not answer (down)');
  });
});

describe('spend_ledger, when SR-Spend does not answer', () => {
  beforeEach(() => {
    h.latest = '2026-12-21';
    post.mockReset().mockRejectedValue(new Error('SPEND_SERVICE_TOKEN is not set'));
  });

  it('says first that cards and categories are missing', async () => {
    for (const about of ['', 'synthetic']) expect(await spendTool({ days: 22, about }, now)).toMatch(/^NOTE: .*NO credit card purchases/);
  });

  it('filters by shop', async () => {
    const text = await spendTool({ days: 22, merchant: 'synthetic' }, now);
    expect(text).toContain('Synthetic Foods');
    expect(text).not.toContain('Example Fuel');
  });

  it('gives every shop when asked for a kind of spending, instead of "none"', async () => {
    const text = await spendTool({ days: 22, merchant: 'groceries' }, now);
    expect(text).toContain('No shop is called "groceries"');
    expect(text).toContain('Synthetic Foods');
    expect(text).toContain('Example Fuel');
  });

  it('warns when the import has stopped', async () => {
    h.latest = '2026-10-30';
    for (const merchant of ['', 'groceries']) expect(await spendTool({ days: 60, merchant }, now)).toContain('WARNING: the newest bank line is from 2026-10-30');
  });
});

describe('the money plan', () => {
  beforeEach(() => post.mockReset());
  it('passes on the view, and gives back the words and the page', async () => {
    post.mockResolvedValueOnce({ text: 'It lasts.', path: '/projects/spend/ahead' });
    expect(await askPlan('forecast')).toEqual({ text: 'It lasts.', url: '/projects/spend/ahead' });
    expect(post).toHaveBeenCalledWith('spend', '/projects/spend/api/plan', { view: 'forecast' }, expect.anything());
  });
  it('keeps an answer to an idea, and closes or opens an alert', async () => {
    post.mockResolvedValue({ text: 'Done.' });
    await markPlan({ idea: 'twin-x', state: 'done' });
    await markPlan({ alert: 'low-2027-01-20' });
    await markPlan({ alert: 'low-2027-01-20', state: 'new' });
    expect(post.mock.calls.map((c) => [c[1], c[2]])).toEqual([
      ['/projects/spend/api/plan', { idea: 'twin-x', state: 'done' }],
      ['/projects/spend/api/alerts', { op: 'close', id: 'low-2027-01-20' }],
      ['/projects/spend/api/alerts', { op: 'open', id: 'low-2027-01-20' }],
    ]);
  });
  it('throws what it said when it refused', async () => {
    post.mockResolvedValueOnce({ error: 'there is no idea with that id' });
    await expect(markPlan({ idea: 'x', state: 'done' })).rejects.toThrow('no idea with that id');
  });
});
