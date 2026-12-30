import { describe, expect, it } from 'vitest';
import { independentVoices, publisherKey, weigh, type Voice } from './standing';

let n = 0;
const v = (publisher: string | null, stance: Voice['stance'] = 'supports', quote = `words number ${++n}`): Voice => ({ sourceId: `s${++n}`, publisher, stance, quote });

describe('standing', () => {
  it('is single until a second publisher says so', () => {
    expect(weigh([v('NAO')])).toEqual({ standing: 'single', supporting: 1, against: 0 });
    expect(weigh([v('NAO'), v('nao'), v('The NAO')]).standing).toBe('single');
    expect(weigh([v('NAO'), v('ONS')])).toEqual({ standing: 'agreed', supporting: 2, against: 0 });
  });

  it('does not take copied words for a second opinion', () => {
    const release = 'The programme will save two hundred million pounds over the next five years, ministers said.';
    expect(weigh([v('Paper A', 'supports', release), v('Paper B', 'supports', `\u201c${release}\u201d`)]).standing).toBe('single');
    expect(weigh([v('Paper A', 'supports', release), v('Paper B', 'supports', release), v('Paper C')]).standing).toBe('agreed');
    // Few words can match by chance.
    expect(weigh([v('Paper A', 'supports', 'It opened in 1931.'), v('Paper B', 'supports', 'It opened in 1931.')]).standing).toBe('agreed');
  });

  it('joins copies in a chain', () => {
    const one = 'a long passage that was printed in more than one place, word for word, by several papers';
    const two = 'another long passage that was printed in more than one place, by several other papers';
    expect(independentVoices([v('A', 'supports', one), v('B', 'supports', one), v('B', 'supports', two), v('C', 'supports', two)])).toBe(1);
  });

  it('counts publishers it cannot name as one', () => {
    expect(weigh([v(null), v('')]).standing).toBe('single');
    expect(weigh([v(null), v('ONS')]).standing).toBe('agreed');
  });

  it('separates a dispute from a contradiction', () => {
    expect(weigh([v('A'), v('B', 'contradicts')]).standing).toBe('disputed');
    expect(weigh([v('A'), v('B'), v('C', 'contradicts')]).standing).toBe('disputed');
    expect(weigh([v('A'), v('B', 'contradicts'), v('C', 'contradicts')]).standing).toBe('contradicted');
    expect(weigh([v('A'), v('B', 'contradicts'), v('b', 'contradicts')]).standing).toBe('disputed');
    expect(weigh([v('A', 'contradicts')]).standing).toBe('contradicted');
    expect(weigh([v('A'), v('B'), v('C', 'contradicts'), v('D', 'contradicts')]).standing).toBe('disputed');
  });

  it('knows one publisher by its different names', () => {
    expect(publisherKey('The Example Post')).toBe(publisherKey('example post'));
    expect(publisherKey('www.example.org')).toBe(publisherKey('example.org'));
    expect(publisherKey('Theatre News')).toBe('theatre news');
  });
});
