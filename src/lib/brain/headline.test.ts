import { describe, expect, it } from 'vitest';
import { factoryHeadline, headline } from './headline';

describe('the one sentence', () => {
  it('counts none, one and many', () => {
    expect(headline({ needs: 0, running: 0, held: false })).toBe('Nothing needs you.');
    expect(headline({ needs: 0, running: 1, held: false })).toBe('Nothing needs you. One thing is being looked at.');
    expect(headline({ needs: 0, running: 2, held: false })).toBe('Nothing needs you. Two things are being looked at.');
    expect(headline({ needs: 1, running: 0, held: false })).toBe('One thing needs you.');
    expect(headline({ needs: 2, running: 3, held: false })).toBe('Two things need you. The rest is moving.');
    expect(headline({ needs: 14, running: 0, held: false })).toBe('14 things need you.');
  });

  it('says hold first, and never that nothing needs him when the list was not read', () => {
    expect(headline({ needs: 0, running: 2, held: true })).toBe('Everything is on hold.');
    expect(headline({ needs: 1, running: 0, held: true })).toBe('Everything is on hold. One thing needs you.');
    expect(headline({ needs: null, running: 0, held: false })).toBe('Nothing is being looked at just now.');
    expect(headline({ needs: null, running: 1, held: false })).toBe('One thing is being looked at.');
  });

  it('says how much of the factory is stuck', () => {
    expect(factoryHeadline({ stuck: 0, held: false })).toBe('Everything is flowing.');
    expect(factoryHeadline({ stuck: 1, held: false })).toBe('One part is stuck.');
    expect(factoryHeadline({ stuck: 2, held: true })).toBe('On hold. Two parts are stuck.');
  });
});
