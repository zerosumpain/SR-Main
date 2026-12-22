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
import { askSpend, spendTool } from './spend.server';

const now = new Date('2026-12-22T10:00:00Z');

describe('spend_ledger, answered by SR-Spend', () => {
  it('passes on the question, only the parts it knows, and gives back the words and the page', async () => {
    post.mockResolvedValueOnce({ text: 'Spent: £80.00', path: '/projects/spend/explore?days=30' });
    expect(await askSpend({ about: 'groceries', period: 'last_month', nonsense: 1, category: '' }, now)).toEqual({ text: 'Spent: £80.00', url: '/projects/spend/explore?days=30' });
    expect(post).toHaveBeenCalledWith('spend', '/projects/spend/api/ask', { about: 'groceries', period: 'last_month' }, expect.anything());
  });
  it('hands back its complaint about a bad question, and never a link to anywhere else', async () => {
    post.mockResolvedValueOnce({ error: 'view must be one of summary, payments' });
    expect((await askSpend({ view: 'x' }, now)).text).toContain('view must be one of');
    post.mockResolvedValueOnce({ text: 'ok', path: 'https://evil.example' });
    expect((await askSpend({}, now)).url).toBeNull();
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
