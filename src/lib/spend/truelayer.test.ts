import { describe, it, expect } from 'vitest';
import {
  cleanMerchant,
  fromTrueLayerAccount,
  fromTrueLayerCard,
  fromTrueLayerTx,
  fromStandingOrder,
  halveRange,
  localDay,
  sliceRange,
  windowFor,
} from './truelayer';

describe('fromTrueLayerTx', () => {
  const base = {
    transaction_id: 't1',
    timestamp: '2026-12-18T23:30:00+00:00',
    description: 'BEAN THERE COFFEE',
    transaction_type: 'DEBIT',
    transaction_category: 'PURCHASE',
    transaction_classification: ['Food & Dining', 'Coffee shops'],
    merchant_name: 'Bean There',
    amount: -3.4,
    currency: 'GBP',
  };

  it('reads a debit as money out, in minor units, on the London day', () => {
    const tx = fromTrueLayerTx(base, 'acc')!;
    expect(tx).toMatchObject({ direction: 'out', amountMinor: 340, day: '2026-12-18', category: 'Food & Dining', subcategory: 'Coffee shops', merchant: 'Bean There', sourceId: 'acc' });
  });

  it('keys the day to London, not UTC (BST evening lands on the next UTC day)', () => {
    expect(localDay('2026-07-01T23:30:00Z')).toBe('2026-07-02');
  });

  it('trusts transaction_type over the sign, as cards report purchases positive', () => {
    expect(fromTrueLayerTx({ ...base, amount: 3.4 }, 'card')!.direction).toBe('out');
    expect(fromTrueLayerTx({ ...base, transaction_type: 'CREDIT', amount: -3.4 }, 'card')!.direction).toBe('in');
  });

  it('drops what cannot be read with confidence', () => {
    expect(fromTrueLayerTx({ ...base, amount: 0 }, 'a')).toBeNull();
    expect(fromTrueLayerTx({ ...base, transaction_id: '' }, 'a')).toBeNull();
    expect(fromTrueLayerTx({ ...base, timestamp: 'nope' }, 'a')).toBeNull();
    expect(fromTrueLayerTx({ ...base, transaction_type: 'PENDING' }, 'a')).toBeNull();
  });

  it('falls back from the kind when TrueLayer gives no classification', () => {
    expect(fromTrueLayerTx({ ...base, transaction_classification: [], transaction_category: 'ATM' }, 'a')!.category).toBe('Cash');
    expect(fromTrueLayerTx({ ...base, transaction_classification: [], transaction_category: 'PURCHASE' }, 'a')!.category).toBe('Uncategorised');
  });
});

describe('cleanMerchant', () => {
  it('strips the card reference, store number and country from a NatWest-style line', () => {
    expect(cleanMerchant('4628 18DEC26 C , FRESHWAY STORES 3297 , LEEDS GB')).toBe('Freshway Stores');
  });
  it('groups branches of one shop under one name', () => {
    expect(cleanMerchant('CORNER GROCER 0412')).toBe(cleanMerchant('CORNER GROCER 0977'));
  });
  it('leaves mixed-case names as the bank wrote them', () => {
    expect(cleanMerchant('eBay Marketplace')).toBe('eBay Marketplace');
  });
});

describe('sources', () => {
  it('never carries account numbers to the page', () => {
    const s = fromTrueLayerAccount({ account_id: 'a1', display_name: 'Current', account_number: { number: '12345678', sort_code: '12-34-56' }, provider: { display_name: 'Bank' } })!;
    expect(JSON.stringify(s)).not.toContain('12345678');
    expect(JSON.stringify(s)).not.toContain('12-34-56');
  });
  it('names a card by its last four only', () => {
    expect(fromTrueLayerCard({ account_id: 'c1', display_name: 'Credit card', partial_card_number: '************4321' })!.name).toBe('Credit card ··4321');
  });
  it('reads a standing order payee and next payment', () => {
    expect(fromStandingOrder({ payee: 'HARBOUR LETTINGS', next_payment_amount: 1250, next_payment_date: '2027-01-01T00:00:00Z', frequency: 'Monthly' }, 'a')).toMatchObject({
      name: 'Harbour Lettings',
      amountMinor: 125000,
      nextDay: '2027-01-01',
    });
  });
});

describe('ranges', () => {
  it('slices a window into back-to-back ranges with no gap or overlap', () => {
    const s = sliceRange('2026-01-01', '2026-03-05', 31);
    expect(s[0]).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(s[1].from).toBe('2026-02-01');
    expect(s[s.length - 1].to).toBe('2026-03-05');
  });
  it('halves a range down to a single day, then stops', () => {
    expect(halveRange({ from: '2026-01-01', to: '2026-01-04' })).toEqual([
      { from: '2026-01-01', to: '2026-01-02' },
      { from: '2026-01-03', to: '2026-01-04' },
    ]);
    expect(halveRange({ from: '2026-01-01', to: '2026-01-02' })).toEqual([
      { from: '2026-01-01', to: '2026-01-01' },
      { from: '2026-01-02', to: '2026-01-02' },
    ]);
    expect(halveRange({ from: '2026-01-01', to: '2026-01-01' })).toBeNull();
  });
  it('makes a window of exactly the asked-for days, ending today', () => {
    expect(windowFor(new Date('2026-12-19T10:00:00Z'), 30)).toEqual({ from: '2026-11-20', to: '2026-12-19' });
  });
});
