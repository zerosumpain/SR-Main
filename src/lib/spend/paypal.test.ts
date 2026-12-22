import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/tools/tools/apis', () => ({ callCatalogApi: vi.fn() }));
import { fromPayPalDetail } from './paypal';
import { loadPayPal } from './paypal.server';

const detail = (id: string, value: string, extra: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) => ({
  transaction_info: { transaction_id: id, transaction_initiation_date: '2026-11-03T23:30:00+0000', transaction_event_code: 'T0006', transaction_status: 'S', transaction_amount: { value, currency_code: 'GBP' }, ...extra },
  ...rest,
});

describe('PayPal activity', () => {
  it('reads the shop, the items, the reference and the sign', () => {
    const r = fromPayPalDetail(
      detail('A1', '-12.40', { paypal_reference_id: 'B2' }, { payer_info: { payer_name: { alternate_full_name: 'Example Games' } }, cart_info: { item_details: [{ item_name: 'A  board game' }] } }),
    );
    expect(r).toEqual({ id: 'A1', ts: '2026-11-03T23:30:00.000Z', day: '2026-11-03', code: 'T0006', status: 'S', refId: 'B2', name: 'Example Games', items: ['A board game'], amountMinor: -1240, currency: 'GBP' });
    expect(fromPayPalDetail(detail('A1', 'x'))).toBeNull();
  });

  it('halves a range that comes back cut, follows pages, and gives nothing rather than part of it', async () => {
    const asked: string[] = [];
    const call = vi.fn(async ({ query }: { query?: Record<string, unknown> }) => {
      const key = `${String(query!.start_date).slice(0, 10)}..${String(query!.end_date).slice(0, 10)}#${query!.page}`;
      asked.push(key);
      if (key === '2026-10-01..2026-10-10#1') return { success: true, data: { truncated: true } };
      const two = key.startsWith('2026-10-01..2026-10-05');
      return { success: true, data: { json: { total_pages: two ? 2 : 1, transaction_details: [detail(key, '-1.00')] } } };
    });
    const got = await loadPayPal({ from: '2026-10-01', to: '2026-10-10' }, call as never);
    expect(got.error).toBeNull();
    expect(asked).toEqual(['2026-10-01..2026-10-10#1', '2026-10-01..2026-10-05#1', '2026-10-01..2026-10-05#2', '2026-10-06..2026-10-10#1']);
    expect(got.rows).toHaveLength(3);
    const failed = await loadPayPal({ from: '2026-10-01', to: '2026-10-10' }, (async () => ({ success: false, error: 'HTTP 500' })) as never);
    expect(failed).toMatchObject({ rows: [], error: 'PayPal could not be read: HTTP 500' });
  });
});
