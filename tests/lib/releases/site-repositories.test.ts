import { describe, expect, it } from 'vitest';
// @ts-expect-error plain node script
import { siteRepositories } from '../../../scripts/site-repositories.mjs';

const repo = (name: string, over = {}) => ({ name, url: `https://github.com/zerosumpain/${name}`, description: '', homepageUrl: '', isArchived: false, isEmpty: false, ...over });
const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => repo(n));
const of = (extra: object[], labels: object[] = []) => siteRepositories([...six, ...extra], labels).filter((r: { id: string }) => r.id.length > 1);

describe('every repository, from GitHub', () => {
  it('takes in a new one that nobody has labelled', () => {
    expect(of([repo('SR-New', { description: 'Tide tables — for the coast. More words.', homepageUrl: 'https://example.test/' })])).toEqual([
      { id: 'sr-new', name: 'SR-New', url: 'https://github.com/zerosumpain/SR-New', role: 'Tide tables', liveUrl: 'https://example.test/' },
    ]);
  });
  it('keeps the id and the words a labelled one has, so an archived row stays archived', () => {
    const label = { id: 'health', name: 'SR-Health', url: 'https://github.com/zerosumpain/SR-Health', role: 'Health', liveUrl: 'https://example.test/health' };
    expect(of([repo('SR-Health', { description: 'Other words' })], [label])).toEqual([label]);
  });
  it('leaves out SR-Main, the archived, the empty, and a label GitHub does not list', () => {
    const gone = { id: 'gone', name: 'Gone', url: 'https://github.com/zerosumpain/Gone', role: 'x' };
    expect(of([repo('SR-Main'), repo('Old', { isArchived: true }), repo('Blank', { isEmpty: true })], [gone])).toEqual([]);
  });
  it('refuses a short answer and a shared id, rather than emptying the page', () => {
    expect(() => siteRepositories([repo('a')])).toThrow(/cannot be right/);
    expect(() => of([repo('SR-New'), repo('sr-new')])).toThrow(/share the id/);
  });
});
