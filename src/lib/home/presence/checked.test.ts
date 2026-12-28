import { describe, expect, it } from 'vitest';
import { checksOn, heldIds, idOf, saysOf, screenOf, type Check, type Checks } from './checked';

const c = (id: string, x: Partial<Check> = {}): Check => ({ id, screens: ['patterns'], text: id, verdict: 'ok', why: '', because: null, by: 'jkai', held: false, sig: 's', says: 'w', at: '', ...x });

describe('the page an address belongs to', () => {
  it('goes to the nearest one above it', () => {
    expect(screenOf('/home')).toBe('now');
    expect(screenOf('/home/people/patterns/trips/abc')).toBe('trips');
    expect(screenOf('/home/people/patterns')).toBe('patterns');
    expect(screenOf('/home/devices')).toBe('devices');
  });
  it('does not call everything under /home the front page', () => {
    expect(screenOf('/home/new-thing')).toBeNull();
    expect(screenOf('/homework')).toBeNull();
  });
});

describe('the checks', () => {
  const checks: Checks = { at: 'x', waiting: 0, error: null, items: Object.fromEntries([c('a'), c('b', { verdict: 'doubt' }), c('d', { verdict: 'wrong', held: true }), c('e', { screens: ['now'] })].map((x) => [x.id, x])) };
  it('lists a page its own, worst first', () => expect(checksOn(checks, 'patterns').map((x) => x.id)).toEqual(['d', 'b', 'a']));
  it('holds only what is held', () => expect([...heldIds(checks)]).toEqual(['d']));
  it('takes a line with a new count for the same line', () => {
    expect(idOf.finding('Ann went 5 times')).toBe(idOf.finding('Ann went 12 times'));
    expect(saysOf('Ann went 5 times')).not.toBe(saysOf('Bob went 5 times'));
  });
});
