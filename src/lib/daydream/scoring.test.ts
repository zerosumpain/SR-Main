import { describe, expect, it } from 'vitest';
import { BAR, BAR_HIGH, BAR_LOW, FEEDBACK_HALF_LIFE_DAYS, barFrom, decayFactor, tallyFeedback, turnedDown, type FeedbackRow } from './scoring';

const NOW = new Date('2026-08-26T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const vote = (feedback: FeedbackRow['feedback'], age = 0, feedbackSource?: FeedbackRow['feedbackSource']): FeedbackRow => ({ kind: 'k', feedback, feedbackAt: daysAgo(age), feedbackSource });

describe('the bar his answers set', () => {
  it('starts in the middle, and a no moves it further than a yes', () => {
    expect(barFrom()).toBe(BAR);
    expect(barFrom({ yes: 1, no: 0 })).toBe(BAR - 3);
    expect(barFrom({ yes: 0, no: 1 })).toBe(BAR + 4);
  });
  it('has a top and a bottom, so no run of answers settles it for good', () => {
    expect(barFrom({ yes: 50, no: 0 })).toBe(BAR_LOW);
    expect(barFrom({ yes: 0, no: 50 })).toBe(BAR_HIGH);
  });
  it('keeps a kind off his phone only when he has turned it down again and again', () => {
    expect(turnedDown(undefined)).toBe(false);
    expect(turnedDown({ yes: 0, no: 4 })).toBe(false);
    expect(turnedDown({ yes: 0, no: 5 })).toBe(true);
    expect(turnedDown({ yes: 15, no: 11 })).toBe(false);
    expect(turnedDown({ yes: 2, no: 11 })).toBe(true);
  });
  it('lets a kind back when he starts saying yes', () => {
    expect(turnedDown({ yes: 1, no: 5 })).toBe(false);
  });
});

describe('what he has said, for the model to read', () => {
  it('halves a vote at the half-life, and never counts one for more than itself', () => {
    expect(decayFactor(NOW, NOW)).toBe(1);
    expect(decayFactor(daysAgo(FEEDBACK_HALF_LIFE_DAYS), NOW)).toBeCloseTo(0.5, 5);
    expect(decayFactor(daysAgo(-5), NOW)).toBe(1);
  });
  it('leaves out a mute, which is not a vote', () => {
    expect(tallyFeedback([vote('never_kind'), vote('useful')], NOW)).toEqual({ useful: 1, notUseful: 0 });
  });
  it('takes a no to one note as being about that note', () => {
    expect(tallyFeedback([vote('not_useful'), vote('not_useful')], NOW)).toEqual({ useful: 0, notUseful: 0 });
    expect(tallyFeedback([{ ...vote('not_useful'), feedbackNote: 'not_my_thing' }], NOW).notUseful).toBe(1);
  });
  it('counts what he said over what he sorted, and that over what was inferred', () => {
    const of = (s: FeedbackRow['feedbackSource']) => tallyFeedback([vote('useful', 0, s)], NOW).useful;
    expect(of('explicit')).toBeGreaterThan(of('triage'));
    expect(of('triage')).toBeGreaterThan(of('action'));
    expect(of('action') * 2).toBeLessThan(of('explicit'));
    expect(of(null)).toBe(of('explicit'));
  });
});
