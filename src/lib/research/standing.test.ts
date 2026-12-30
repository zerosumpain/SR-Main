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

  it('knows a release with a word changed, or quoted in part, for the same release', () => {
    const release = 'The Larchfield Trust will open a new 40 bed rehabilitation wing at its Elm Street site in the autumn of 2027.';
    const both = (one: string, two: string) => weigh([v('Paper A', 'supports', one), v('Paper B', 'supports', two)]).standing;
    expect(both(release, release.replace('in the autumn', 'during the autumn'))).toBe('single');
    expect(both(release, `Good news for the town. ${release.replace('in the', 'during the')} Work starts in May, the trust said.`)).toBe('single');
  });

  it('leaves two people who put one fact in their own words as two', () => {
    const both = (one: string, two: string) => independentVoices([v('A', 'supports', one), v('B', 'supports', two)]);
    expect(both('Contour lines that are close together show that the ground is steep.', 'Contour lines drawn close together mean that the ground there is steep.')).toBe(2);
    expect(both(
      'The Larchfield Trust will open a new 40 bed rehabilitation wing at its Elm Street site in the autumn of 2027.',
      'A rehabilitation wing with 40 beds is due to open at the Elm Street site of the Larchfield Trust in autumn 2027, our reporter found.',
    )).toBe(2);
    // Two trials written up to one pattern.
    expect(both(
      'In a trial of 84 office workers, listening to birdsong lowered measured stress after a week of it.',
      'In a trial of 210 office workers, listening to birdsong lowered measured stress after a week of it.',
    )).toBe(2);
    // Short and plain: one word apart is still chance.
    expect(both('The Testmere viaduct opened to traffic in the spring of the year 1887.', 'The Testmere viaduct opened to trains in the spring of the year 1887.')).toBe(2);
    expect(both('It opened in 1931.', 'The bridge is old. It opened in 1931. It has three arches and is well looked after by the council.')).toBe(2);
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
