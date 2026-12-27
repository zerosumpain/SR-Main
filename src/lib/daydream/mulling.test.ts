import { describe, expect, it, vi } from 'vitest';
vi.mock('$lib/db', () => ({ db: {} }));
import { chatTrace } from './joined/traces';
import { gotToWords } from './mulling.server';

describe('where a chat got to', () => {
  it('says what is dealt with, so it is not suggested again', () => {
    expect(gotToWords({ done: true, gist: 'Reminder set for 27 December.' })).toBe('Already dealt with: Reminder set for 27 December.');
    expect(gotToWords({ done: false, gist: 'Asked who is liable.' })).toBe('Where it got to: Asked who is liable.');
    expect(gotToWords(null)).toBe('');
  });
  it('is on the card a look is given', () => {
    const t = chatTrace({ id: 'c', title: 'Remind me', opening: 'Remind me on the 27th', gotTo: 'Already dealt with: Reminder set.', at: '2026-12-24T07:00:00Z' });
    expect(t.text).toContain('Already dealt with: Reminder set.');
  });
});
