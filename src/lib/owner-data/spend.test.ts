import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerLine } from './ledger';

const line = (id: string, merchant: string, amountMinor: number): LedgerLine =>
  ({ id, sourceNoteId: `truelayer:${id}`, merchant, amountMinor, currency: 'GBP', day: '2026-12-20', source: 'bank', role: 'charge', pairedWith: [] }) as unknown as LedgerLine;
const h = vi.hoisted(() => ({ latest: '2026-12-21' }));
vi.mock('./ledger.server', () => ({
  loadLedger: async () => [line('a', 'Synthetic Foods', 1250), line('b', 'Example Fuel', 4000)],
  latestLedgerDays: async () => ({ bank: h.latest, paypal: null }),
}));
import { spendTool } from './spend.server';

const now = new Date('2026-12-22T10:00:00Z');

describe('spend_ledger', () => {
  beforeEach(() => {
    h.latest = '2026-12-21';
  });

  it('filters by shop', async () => {
    const text = await spendTool({ days: 22, merchant: 'synthetic' }, now);
    expect(text).toContain('Synthetic Foods');
    expect(text).not.toContain('Example Fuel');
  });

  it('gives every shop when asked for a kind of spending, instead of "none"', async () => {
    const text = await spendTool({ days: 22, merchant: 'groceries' }, now);
    expect(text).toMatch(/^No shop is called "groceries"/);
    expect(text).toContain('Synthetic Foods');
    expect(text).toContain('Example Fuel');
  });

  it('leads with the warning when the import has stopped', async () => {
    h.latest = '2026-10-30';
    for (const merchant of ['', 'groceries']) expect(await spendTool({ days: 60, merchant }, now)).toMatch(/^WARNING: the newest bank line is from 2026-10-30/);
  });
});
