import { describe, expect, it } from 'vitest';
import { ringsForDeadline } from './ring';

const base = { outcome: 'efficiency', subject: 'event:academic-mentoring-day', until: '2026-11-18', written: '2026-11-17', today: '2026-11-17' };

describe('what may make a sound', () => {
  it('rings for an event tomorrow and for money due the day after', () => {
    expect(ringsForDeadline(base)).toBe(true);
    expect(ringsForDeadline({ ...base, outcome: 'money_analysis', subject: null, until: '2026-11-19' })).toBe(true);
  });
  it('still rings on the last day, when an open note is chased', () => {
    expect(ringsForDeadline({ ...base, today: '2026-11-18' })).toBe(true);
  });
  it('is silent when the date is only the day it was written', () => {
    expect(ringsForDeadline({ ...base, until: '2026-11-17' })).toBe(false);
  });
  it('is silent beyond 48 hours, once past, and with no date', () => {
    expect(ringsForDeadline({ ...base, until: '2026-11-20' })).toBe(false);
    expect(ringsForDeadline({ ...base, today: '2026-11-19' })).toBe(false);
    expect(ringsForDeadline({ ...base, until: null })).toBe(false);
  });
  it('is silent for lights, walks and ideas', () => {
    expect(ringsForDeadline({ ...base, subject: 'device:study-lights' })).toBe(false);
    expect(ringsForDeadline({ ...base, subject: 'thing:walk' })).toBe(false);
    expect(ringsForDeadline({ ...base, outcome: 'build', subject: 'sender:github' })).toBe(false);
  });
});
