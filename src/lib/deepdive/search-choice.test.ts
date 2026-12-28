import { describe, expect, it } from 'vitest';
import { SEARCH_CREDITS } from '$lib/context/research-meter';
import { TAVILY_CREDITS, describeSearch, describeSearches } from './search-choice';

describe('saying what a search will use', () => {
  it('quotes the prices the meter bills', () => {
    expect(TAVILY_CREDITS).toEqual(SEARCH_CREDITS);
  });
  it('says basic goes to Brave first, and gives the recorded reason', () => {
    const s = describeSearch({ searchDepth: 'basic', maxResults: 15, searchReason: 'Snippets name\n the size.' });
    expect(s).toContain('Basic web search, up to 15 results.');
    expect(s).toContain('Brave first while its free searches last (900 a month), then Tavily at 1 credit a run.');
    expect(s).toContain('Why these options: Snippets name the size.');
  });
  it('says advanced costs two credits every run, and when nobody said why', () => {
    const s = describeSearch({ searchDepth: 'advanced', topic: 'news', days: 3 });
    expect(s).toContain('Advanced web search of news from the last 3 days, up to 5 results.');
    expect(s).toContain('2 credits a run, because only Tavily has advanced depth');
    expect(s).toContain('No reason was recorded');
  });
  it('says a written answer costs a Tavily credit', () => {
    expect(describeSearch({ includeAnswer: 'true' })).toContain('1 credit a run, because only Tavily writes a summary answer');
  });
  it('describes only the search steps of a workflow', () => {
    expect(describeSearches([{ type: 'trigger' }, { type: 'tavily-search', label: 'Find stock', config: {} }])).toEqual([{ step: 'Find stock', search: describeSearch({}) }]);
  });
});
