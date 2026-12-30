import { describe, expect, it } from 'vitest';
import { claimKey, isPrimary, judgeEvidence, searchWords, sourcesFor } from './check.server';
import { titleMatch } from './links.server';
import type { CheckEvidence } from './types';

const e = (url: string, stance: 'supports' | 'contradicts', quote = `words from ${url}`): CheckEvidence => ({ url, title: url, publisher: null, stance, quote });

describe('the verdict', () => {
  it('needs two publishers or one primary source', () => {
    expect(judgeEvidence([e('https://a.example/1', 'supports'), e('https://a.example/2', 'supports')]).verdict).toBe('not-found');
    expect(judgeEvidence([e('https://a.example/1', 'supports'), e('https://b.example/2', 'supports')]).verdict).toBe('supported');
    expect(judgeEvidence([e('https://www.ons.gov.uk/x', 'supports')]).verdict).toBe('supported');
    expect(judgeEvidence([e('https://www.gov.uk/x', 'contradicts')]).verdict).toBe('contradicted');
  });
  it('counts copied words once', () => {
    const copy = 'The council confirmed that the scheme will close at the end of the financial year.';
    expect(judgeEvidence([e('https://a.example/1', 'supports', copy), e('https://b.example/2', 'supports', copy)]).verdict).toBe('not-found');
  });
  it('is disputed with both sides and not found with neither', () => {
    expect(judgeEvidence([e('https://www.gov.uk/x', 'supports'), e('https://b.example/2', 'contradicts')]).verdict).toBe('disputed');
    expect(judgeEvidence([]).verdict).toBe('not-found');
  });
  it('knows an official body from a name that only looks like one', () => {
    expect(isPrimary('https://legislation.gov.uk/a')).toBe(true);
    expect(isPrimary('https://gov.uk.example.com/a')).toBe(false);
  });
});

describe('where a check looks', () => {
  it('picks two or three free sources from the words', () => {
    expect(sourcesFor('The law says a court may fine you')).toEqual(['legislation', 'govuk', 'caselaw']);
    expect(sourcesFor('Penguins live in the north')).toEqual(['wikipedia', 'gdelt']);
    for (const claim of ['Inflation rose 4%', 'A study found the drug works', 'x']) expect(sourcesFor(claim).length).toBeGreaterThanOrEqual(2);
  });
  it('searches only the claim’s own telling words', () => {
    expect(searchWords('It is said that the fee was 9,000 a year')).toBe('fee 9,000 year');
  });
  it('treats the same words the same', () => {
    expect(claimKey('The fee is £9,250.')).toBe(claimKey('  the fee is £9,250 '));
  });
});

describe('matching a title', () => {
  it('needs the whole title or most of its telling words', () => {
    expect(titleMatch('Data Spine', 'How would a data spine work in schools?')).toContain('names');
    expect(titleMatch('Funding rural bus services', 'What funds buses in rural areas?')).toContain('shares');
    expect(titleMatch('Schools', 'Schools everywhere')).toBeNull();
    expect(titleMatch('A monthly pulse on suppliers', 'A monthly report on schools')).toBeNull();
  });
});
