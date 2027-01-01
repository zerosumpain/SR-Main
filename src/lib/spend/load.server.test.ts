import { describe, it, expect, vi, beforeEach } from 'vitest';

// The bank gives 90 days without a fresh sign-in, and answers 403 for older
// history. That is a limit, not a dead token: the window shortens, the newest
// days are kept, and nobody is told to re-link.

const calls: string[] = [];
let oldest = '2026-09-22'; // the bank's earliest open day
let dead = false;
let balance: 'ok' | 'refused' = 'ok';

vi.mock('$lib/tools/tools/apis', () => ({
  callCatalogApi: vi.fn(async ({ path, query }: { path: string; query?: { from: string; to: string } }) => {
    calls.push(query ? `${path.split('/')[4]} ${query.from}..${query.to}` : path);
    if (dead) return { success: false, error: 'HTTP 401', data: { status: 401 } };
    if (path === '/data/v1/accounts') return { success: true, data: { status: 200, json: { results: [{ account_id: 'acc', display_name: 'Current', account_type: 'TRANSACTION', currency: 'GBP' }] } } };
    if (path === '/data/v1/cards') return { success: true, data: { status: 200, json: { results: [] } } };
    if (path.endsWith('/balance')) return balance === 'ok' ? { success: true, data: { status: 200, json: { results: [{ currency: 'GBP', current: -12.5, available: 487.5, overdraft: 500 }] } } } : { success: false, error: 'HTTP 403', data: { status: 403 } };
    if (path.endsWith('/transactions')) {
      if (query!.from < oldest) return { success: false, error: 'HTTP 403', data: { status: 403, json: { error: 'sca_exceeded' } } };
      return {
        success: true,
        data: { status: 200, json: { results: [{ transaction_id: `t${query!.from}`, timestamp: `${query!.to}T10:00:00Z`, description: 'SHOP', amount: -5, currency: 'GBP', transaction_type: 'DEBIT', transaction_category: 'PURCHASE', transaction_classification: [] }] } },
      };
    }
    return { success: true, data: { status: 200, json: { results: [] } } };
  }),
}));

const { loadSpend, clearSpendCache } = await import('./load.server');
const now = new Date('2026-12-20T16:00:00Z');

beforeEach(() => {
  calls.length = 0;
  oldest = '2026-09-22';
  dead = false;
  balance = 'ok';
  clearSpendCache();
});

describe('loadSpend and the 90-day limit', () => {
  it('keeps the newest 90 days and says why when the bank refuses older history', async () => {
    const r = await loadSpend({ days: 365, psuIp: null, now });
    expect(r.error).toBeNull();
    expect(r.authDead).toBe(false);
    expect(r.from).toBe('2026-09-22');
    expect(r.to).toBe('2026-12-20');
    expect(r.txs.length).toBeGreaterThan(0);
    expect(r.txs.every((t) => t.day >= '2026-09-22')).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/only the last 90 days.*22 September 2026 onward/);
    expect(r.warnings.join(' ')).not.toMatch(/re-link/i);
    // Open days first, then ONE older slice is tried and refused: no hammering.
    const tx = calls.filter((c) => c.startsWith('acc '));
    expect(tx.slice(0, 3)).toEqual(['acc 2026-09-22..2026-10-22', 'acc 2026-10-23..2026-11-22', 'acc 2026-11-23..2026-12-20']);
    expect(tx).toHaveLength(4);
    expect(tx[3]).toBe('acc 2026-08-22..2026-09-21');
  });

  it('reads the whole year just after linking, when the bank allows it', async () => {
    oldest = '2000-01-01';
    const r = await loadSpend({ days: 365, psuIp: null, now });
    expect(r.from).toBe('2025-12-21');
    expect(r.warnings).toEqual(expect.not.arrayContaining([expect.stringMatching(/only the last/)]));
  });

  it('starts the window where the bank stopped, when it gives some older months', async () => {
    oldest = '2026-07-01';
    const r = await loadSpend({ days: 365, psuIp: null, now });
    expect(r.from).toBe('2026-07-22');
    expect(r.warnings.join(' ')).toMatch(/22 July 2026 onward/);
  });

  it('a 90-day window never asks for older history', async () => {
    const r = await loadSpend({ days: 90, psuIp: null, now });
    expect(r.from).toBe('2026-09-22');
    expect(r.warnings).toEqual(expect.not.arrayContaining([expect.stringMatching(/only the last/)]));
    expect(calls.filter((c) => c.startsWith('acc ')).every((c) => c >= 'acc 2026-09-22')).toBe(true);
  });

  it('still says re-link when the token itself is refused', async () => {
    dead = true;
    const r = await loadSpend({ days: 365, psuIp: null, now });
    expect(r.authDead).toBe(true);
    expect(r.error).toMatch(/Re-link/);
  });
});

describe('what each account holds', () => {
  it('comes back signed, in pence, with the overdraft as its limit', async () => {
    const r = await loadSpend({ days: 90, psuIp: null, now });
    expect(r.balances).toEqual([{ sourceId: 'acc', currentMinor: -1250, availableMinor: 48750, limitMinor: 50000, currency: 'GBP', at: expect.any(String) }]);
  });
  it('is only missed when the bank refuses it: the ledger stands and the link is not called dead', async () => {
    balance = 'refused';
    const r = await loadSpend({ days: 90, psuIp: null, now });
    expect(r.balances).toEqual([]);
    expect(r.txs.length).toBeGreaterThan(0);
    expect(r.authDead).toBe(false);
    expect(r.error).toBeNull();
    expect(r.warnings.join(' ')).toMatch(/did not return a balance/);
  });
});
