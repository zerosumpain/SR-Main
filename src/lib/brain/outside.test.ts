import { describe, expect, it } from 'vitest';
import { forOutside } from './outside';

const his = { people: ['Ada Lovelace', 'Will Test'], named: ['Example Department', 'Sampleton'] };

describe('forOutside', () => {
  it('takes out names, places, figures of his and ways to reach him', () => {
    const out = forOutside('Ada and I at the Example Department in Sampleton: how do I lower 61 bpm? Write to a@example.com, AB1 2CD, 07000 000000.', his);
    for (const gone of ['Ada', 'Example Department', 'Sampleton', '61', 'example.com', 'AB1', '07000']) expect(out).not.toContain(gone);
    expect(out).toContain('how do I lower');
  });

  it('takes out initials as he writes them, and leaves short words', () => {
    const short = { people: [], named: ['QZ', 'QzP', 'Gym'] };
    expect(forOutside('Does QZ or the QzP let staff use a gym? The Gym by qz street.', short)).toBe('Does or the let staff use a gym? The Gym by qz street.');
  });

  it('keeps a sum only when it is the limit he gave', () => {
    expect(forOutside('Which small server is best under £500?', his)).not.toContain('500');
    expect(forOutside('Which small server is best under £500?', his, { budget: true })).toContain('£500');
  });

  it('leaves a word that only looks like a name', () => {
    expect(forOutside('Will it run quietly?', his)).toBe('Will it run quietly?');
  });
});
