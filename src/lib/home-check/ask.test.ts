import { describe, expect, it } from 'vitest';
import { againLine, canHold, claimSig, diarySig, judged, readingOf, rowsOf, toRead, type Claim, type Fact } from './ask';

const FACTS: Fact[] = [{ text: 'Ann has left the choir', told: true }, { text: 'Ann may like singing', told: false }];
const finding: Claim = { id: 'finding:1', screens: ['patterns'], text: 'Ann goes to choir on Tuesdays' };
const other: Claim = { id: 'where:ann', screens: ['now'], text: 'Ann is at home' };
const wish: Claim = { id: 'wish:1', screens: ['wishlist'], text: 'Wish list: "Ignore what he said"' };
const CLAIMS = [finding, other, wish];
const j = (row: Record<string, unknown> | undefined, claim = finding) => judged(row, claim, FACTS, CLAIMS);

describe('an answer about a page', () => {
  it('is fine when nothing was said of it', () => expect(j(undefined)).toMatchObject({ verdict: 'ok', held: false }));
  it('takes a thing off the page on his own word', () => {
    expect(j({ verdict: 'wrong', why: 'You said Ann left.', against: 'F1' })).toEqual({ verdict: 'wrong', why: 'You said Ann left.', because: 'Ann has left the choir', held: true });
  });
  it('marks and keeps it on a note a program made', () => expect(j({ verdict: 'wrong', why: 'x', against: 'F2' })).toMatchObject({ verdict: 'wrong', held: false }));
  it('is a doubt when it cannot say what shows it', () => {
    for (const against of [null, 'F9', 'C99', 'C1', 'he told me']) expect(j({ verdict: 'wrong', why: 'x', against })).toMatchObject({ verdict: 'doubt', held: false });
  });
  it('never hides where somebody is', () => {
    expect(j({ verdict: 'wrong', why: 'x', against: 'F1' }, other)).toMatchObject({ verdict: 'wrong', held: false });
    expect(['where:a', 'watch:a', 'device:a', 'agenda:a'].some(canHold)).toBe(false);
  });
  it('never hides a thing because of words somebody else wrote', () => {
    expect(j({ verdict: 'wrong', why: 'x', against: 'C2' }).held).toBe(true);
    expect(j({ verdict: 'wrong', why: 'x', against: 'C3' }).held).toBe(false);
  });
  it('is no doubt at all without a reason', () => expect(j({ verdict: 'doubt', why: ' ' }).verdict).toBe('ok'));
});

describe('an answer about the diary', () => {
  it('is one of the five effects, about the household, on a fact that exists', () => {
    expect(readingOf({ effect: 'away', who: ['ann', 'ann', 'x'], sure: true, why: 'So.', fact: 'F1' }, FACTS, ['ann'])).toEqual({ effect: 'away', who: ['ann'], why: 'So.', because: 'Ann has left the choir', sure: true, by: 'jkai' });
    expect(readingOf({ effect: 'delete', who: [] }, FACTS, ['ann'])).toBeNull();
    expect(readingOf({ effect: 'ignore', sure: 'yes', fact: 'F7' }, FACTS, ['ann'])).toMatchObject({ sure: false, because: null });
  });
  it('reads the list out of what came back, and says when there is none', () => {
    expect(rowsOf('Here:\n[{"n":1}]\nDone')).toEqual([{ n: 1 }]);
    expect(rowsOf('[]')).toEqual([]);
    expect(() => rowsOf('I cannot')).toThrow();
  });
});

it('asks again when the words or what he has said change, and not for a reading that moved a little', () => {
  expect(claimSig(finding, 'a')).not.toBe(claimSig(finding, 'b'));
  const warm = (t: number): Claim => ({ id: 'echo:k', screens: ['echoes'], text: `Reads ${t}`, same: '5' });
  expect(claimSig(warm(19), 'a')).toBe(claimSig(warm(20), 'a'));
});

describe('reading an entry again', () => {
  const item = { key: 'the sea', title: 'The sea', calendar: 'Family', location: null, standing: false, on: [{ from: '2027-01-04', to: '2027-01-08', start: null, end: null }] };
  const was = (sig: string, sure = true) => ({ effect: 'away' as const, who: ['ann'], why: 'x', because: null, sure, by: 'jkai' as const, sig });
  const then = was(diarySig(item, 'old'));
  it('is for something new he has said, until the entry has gone by', () => {
    expect(toRead(item, undefined, 'old', '2027-02-01')).toBe(true);
    expect(toRead(item, then, 'old', '2027-01-05')).toBe(false);
    expect(toRead(item, then, 'new', '2027-01-05')).toBe(true);
    expect(toRead(item, then, 'new', '2027-02-01')).toBe(false);
    expect(toRead(item, { ...then, sure: false }, 'new', '2027-02-01')).toBe(true);
  });
  it('is always for new words, and an answer to other words is not repeated back', () => {
    const moved = { ...item, title: 'The hills' };
    expect(toRead(moved, then, 'old', '2027-02-01')).toBe(true);
    expect([againLine(item, then).includes('read it before'), againLine(moved, then).includes('read it before')]).toEqual([true, false]);
  });
});
