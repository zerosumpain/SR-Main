import { describe, expect, it } from 'vitest';
import { staleFeedNote } from './ledger';

describe('staleFeedNote', () => {
  it('warns once a week has passed without a bank line', () => {
    expect(staleFeedNote({ bank: '2026-10-30', paypal: '2026-11-06' }, '2026-12-22')).toContain('2026-10-30, 53 days ago (PayPal: 2026-11-06)');
    expect(staleFeedNote({ bank: '2026-12-15', paypal: null }, '2026-12-22')).toBe('');
  });
  it('says nothing when no bank was ever linked', () => {
    expect(staleFeedNote({ bank: null, paypal: null }, '2026-12-22')).toBe('');
  });
});
