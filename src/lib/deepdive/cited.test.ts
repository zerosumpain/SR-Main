import { describe, expect, it } from 'vitest';
import { withCited } from './cited';

const pages = [1, 2, 3].map((n) => ({ title: `Page ${n}`, url: `https://x.test/${n}` }));

describe('withCited', () => {
  it('lists the pages it cites, once each and by their own number', () => {
    expect(withCited('Rest helps [3]. So does water [1, 3].\n', pages)).toBe('Rest helps [3]. So does water [1, 3].\n\nSources:\n[1] Page 1: https://x.test/1\n[3] Page 3: https://x.test/3');
  });
  it('leaves out a number with no page behind it', () => {
    expect(withCited('As shown [2] and [9].', pages)).not.toContain('[9] ');
  });
  it('adds nothing when nothing is cited, or the link is already there', () => {
    expect(withCited('No sources.', pages)).toBe('No sources.');
    expect(withCited('See [1](https://x.test/1).', pages)).toBe('See [1](https://x.test/1).');
  });
  it('names a page that has no title', () => {
    expect(withCited('So [1].', [{ title: null, url: 'https://x.test/a' }])).toContain('[1] Source: https://x.test/a');
  });
});
