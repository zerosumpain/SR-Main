import { describe, expect, it } from 'vitest';
import { MARKET_KINDS, MAX_ASKS, marketPrompt, readAsks, readOffers } from './market';

const now = new Date('2027-01-01T12:00:00Z');
const cited = [{ url: 'https://www.bestbuys.example/savings', title: 'Best buys' }];

describe('readAsks', () => {
  it('rounds a size again, so an exact balance can never reach a prompt', () => {
    expect(readAsks({ asks: [{ kind: 'savings', sizeMinor: 1_234_567 }, { kind: 'mobile' }] })).toEqual([{ kind: 'savings', sizeMinor: 1_250_000 }, { kind: 'mobile', sizeMinor: null }]);
    expect(readAsks({ asks: [{ kind: 'loan', sizeMinor: 900 }] })).toEqual([{ kind: 'loan', sizeMinor: 50_000 }]);
  });
  it('refuses a kind it does not know, a bad size, a repeat and a long list', () => {
    for (const asks of [[], [{ kind: 'crypto' }], [{ kind: 'loan', sizeMinor: 12.5 }], [{ kind: 'loan', sizeMinor: -1 }], [{ kind: 'loan' }, { kind: 'loan' }], MARKET_KINDS.slice(0, MAX_ASKS + 1).map((kind) => ({ kind }))]) expect(readAsks({ asks })).toBeTypeOf('string');
    expect(readAsks(null)).toBeTypeOf('string');
  });
});

describe('marketPrompt', () => {
  it('has a brief for every kind, and gives a size only where it matters', () => {
    for (const kind of MARKET_KINDS) expect(marketPrompt({ kind, sizeMinor: 500_000 }, now)).toContain('1 January 2027');
    expect(marketPrompt({ kind: 'savings', sizeMinor: 500_000 }, now)).toContain('£5,000');
    expect(marketPrompt({ kind: 'energy', sizeMinor: 500_000 }, now)).not.toContain('5,000');
  });
});

describe('readOffers', () => {
  const offer = { provider: 'Example Bank', product: 'Saver', rate: 4.6, monthly_gbp: null, fee_pct: null, months: null, bonus_gbp: null, terms: 'A bonus ends.', url: 'https://bestbuys.example/savings?x=1' };
  const read = (offers: unknown[]) => readOffers(JSON.stringify({ summary: 'Look for 4.5%.', offers }), cited)!;
  it('keeps one whose page the search used, and hands the rest back to be opened', () => {
    const r = read([offer, { ...offer, provider: 'Ghost', url: 'https://nowhere.example/a' }, { ...offer, url: 'javascript:alert(1)' }]);
    expect(r.offers).toEqual([{ provider: 'Example Bank', product: 'Saver', rate: 4.6, monthlyMinor: null, feePct: null, months: null, bonusMinor: null, terms: 'A bonus ends.', url: offer.url }]);
    expect(r.unchecked.map((o) => o.provider)).toEqual(['Ghost']);
    expect(r.dropped).toBe(1);
  });
  it('leaves a figure out rather than trust a wild one', () => {
    const [o] = read([{ ...offer, rate: 460, monthly_gbp: -4, months: 0, bonus_gbp: 175, fee_pct: '3%' }]).offers;
    expect(o).toMatchObject({ rate: null, monthlyMinor: null, months: null, bonusMinor: 17_500, feePct: null });
  });
  it('says so when there is nothing to read', () => {
    expect(readOffers('Sorry, nothing.', cited)).toBeNull();
    expect(readOffers('{not json}', cited)).toBeNull();
  });
});
