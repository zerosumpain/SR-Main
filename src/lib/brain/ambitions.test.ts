import { describe, expect, it } from 'vitest';
import {
  AmbitionError, assertRoom, keptWords, leftAlone, lineOf, linesOf, nextGround, nextLook, rhythm, saidIn, saysNo, saysYes, viewOf, type Ambition,
} from './ambitions';

const PIANO = 'Play a whole piece on the piano without stopping';
const now = new Date('2026-12-23T10:00:00Z');
const ambition = (o: Partial<Ambition> = {}): Ambition => ({
  id: 'a1', words: PIANO, state: 'active', ground: 'orange', under: {}, may: [], conversationId: null, everyHours: 24,
  lastLookAt: null, nextLookAt: null, createdAt: now, endedAt: null, ...o,
});
const days = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();

describe('his words', () => {
  it('are kept letter for letter, with only the ends trimmed', () => {
    const typed = '  play a whole peice on teh piano,  without stoping!!\n';
    expect(keptWords(typed)).toBe('play a whole peice on teh piano,  without stoping!!');
  });

  it('are refused, never cut, when there are none or too many', () => {
    expect(() => keptWords('   ')).toThrow(AmbitionError);
    expect(() => keptWords('a'.repeat(501))).toThrow(AmbitionError);
  });

  it('count as written only when the message holds them whole', () => {
    expect(saidIn(`I want this: ${PIANO}. Can you keep it?`, PIANO)).toBe(true);
    expect(saidIn(`I want this: ${PIANO}`, PIANO.toLowerCase())).toBe(false);
    expect(saidIn(PIANO, 'Play a whole piece on the pian')).toBe(false);
    expect(saidIn('piano', 'piano')).toBe(false);
  });
});

describe('five at most', () => {
  it('refuses the sixth with the list', () => {
    const five = ['one', 'two', 'three', 'four', PIANO];
    expect(() => assertRoom(five.slice(1))).not.toThrow();
    expect(() => assertRoom(five)).toThrow(/^Five is the most at once\. Rest one first\.\n• one\n/);
  });

  it('draws each on the next ground nobody holds', () => {
    expect(nextGround([])).toBe('orange');
    expect(nextGround([{ ground: 'orange', state: 'active' }, { ground: 'petrol', state: 'resting' }])).toBe('olive');
    expect(nextGround([{ ground: 'orange', state: 'dropped' }])).toBe('orange');
  });
});

describe('silence', () => {
  it('counts each round-up once, and only what is a week old and newer than the last thing he did', () => {
    expect(leftAlone([days(8), days(8), days(15), days(6), days(30)], days(20), now)).toBe(2);
    expect(leftAlone([days(8)], days(1), now)).toBe(0);
  });

  it('slows at two, to no slower than weekly, and rests at four', () => {
    expect(rhythm(1)).toEqual({ everyHours: 24, rest: false });
    expect(rhythm(2)).toEqual({ everyHours: 48, rest: false });
    expect(rhythm(4)).toEqual({ everyHours: 48, rest: true });
  });

  it('takes the look’s own timing within bounds, and never sooner than silence allows', () => {
    const hours = (asked: number | null, ignored = 0) => (nextLook(now, { asked, ignored }).getTime() - now.getTime()) / 3_600_000;
    expect([hours(null), hours(1), hours(1000), hours(6, 2), hours(72, 2)]).toEqual([24, 6, 168, 48, 72]);
  });

  it('reads a yes and a no', () => {
    expect([saysYes('Yes, done'), saysYes('Not yet'), saysNo('No, drop it'), saysNo('Yes')]).toEqual([true, false, true, false]);
  });
});

describe('what is said of it', () => {
  it('has a line from how it stands', () => {
    expect(lineOf(ambition(), now)).toBe('Looking soon');
    expect(lineOf(ambition(), now, { working: true })).toBe('Working now');
    expect(lineOf(ambition({ under: { asks: [{ id: 'q', text: 'Which piece?', state: 'him', at: days(0) }] } }), now)).toBe('Needs your answer');
    expect(lineOf(ambition({ nextLookAt: new Date('2026-12-23T20:00:00Z') }), now)).toBe('Next look tonight');
    expect(lineOf(ambition({ nextLookAt: new Date('2026-12-24T09:00:00Z') }), now)).toBe('Next look tomorrow');
    expect(lineOf(ambition({ state: 'resting' }), now)).toBe('Resting');
  });

  it('keeps what only this side reads out of the view', () => {
    const view = viewOf(ambition({ under: { touchedAt: days(1), outsideHis: true, noted: ['x'], now: 'Started.' } }), now);
    expect(view.under).toEqual({ now: 'Started.' });
    expect(view.words).toBe(PIANO);
  });

  it('is one line each for a private prompt, and nothing when there are none', () => {
    expect(linesOf([])).toBe('');
    expect(linesOf([ambition({ state: 'resting' })])).toBe('');
    expect(linesOf([ambition({ under: { now: 'Half the piece is in. The rest is not.', limits: 'evenings only' } })])).toBe(
      `[a1] “${PIANO}” Where it stands: Half the piece is in. Limits: evenings only`,
    );
  });
});
