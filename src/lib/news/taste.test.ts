import { describe, expect, it } from 'vitest';
import { weighRelevance } from './desk';
import { story } from './fixture';
import { cleanWord, NO_TASTE, nudgeOf, readTaste, suggestTopics, topicsIn, topicsOf, withoutTopic, withTopic, withVote, type Vote } from './taste';

const follows = (...words: string[]) => words.reduce((t, w) => withTopic(t, 'follow', w, 'now'), NO_TASTE);
const mutes = (...words: string[]) => words.reduce((t, w) => withTopic(t, 'mute', w, 'now'), NO_TASTE);
const vote = (title: string, way: 1 | -1, names: string[] = []): Vote => ({ key: title, title, way, names, at: 'now' });

describe('a topic', () => {
  it('is matched as a whole word, in either case and its plural', () => {
    const t = topicsOf(mutes('rust', 'tariff', 'C++', 'open source'));
    expect(t.muted(story('1', { title: 'Why Rust?' }))).toBe('rust');
    expect(t.muted(story('1', { title: 'A trusted source' }))).toBeNull();
    expect(t.muted(story('1', { title: 'New Tariffs land' }))).toBe('tariff');
    expect(t.muted(story('1', { title: 'Modern C++ tips' }))).toBe('C++');
    expect(t.muted(story('1', { title: 'An open-source map' }))).toBe('open source');
  });
  it('hides a story for its headline or tags, and not for a passing mention', () => {
    const t = topicsOf(mutes('football'));
    expect(t.muted(story('1', { summary: 'He also plays football.' }))).toBeNull();
    expect(t.muted(story('1', { tags: ['football'] }))).toBe('football');
    expect(topicsOf(follows('football')).followed(story('1', { summary: 'He also plays football.' }))).toEqual(['football']);
  });
  it('is on one list at a time', () => {
    const t = withTopic(follows('Rust'), 'mute', 'rust', 'now');
    expect([t.follow, t.mute.map((x) => x.word)]).toEqual([[], ['rust']]);
    expect(withoutTopic(t, 'RUST')).toEqual(NO_TASTE);
  });
  it('is tidied, and refused when there is nothing in it', () => {
    expect(cleanWord('  "Data   sharing", ')).toBe('Data sharing');
    for (const bad of ['', 'a', '--', null, 4]) expect(cleanWord(bad)).toBeNull();
  });
  it('survives whatever was in the row', () => {
    expect(readTaste({ follow: [{ word: 1 }, { word: 'x', at: 'now' }], votes: 'no' })).toEqual({ follow: [{ word: 'x', at: 'now' }], mute: [], votes: [] });
    expect(readTaste(null)).toEqual(NO_TASTE);
  });
});

describe('what it does to a desk', () => {
  it('puts a followed story as high as the graph could', () => {
    const s = story('1', { title: 'Rust 2.0 is out' });
    const w = weighRelevance([s], {}, {}, follows('Rust'));
    expect(w.correlations[s.key]).toMatchObject({ score: 0.95, names: ['Rust'], why: 'You follow Rust.' });
  });
  it('moves the ones like a marked story, by the nearest and not the sum', () => {
    const liked = vote('A new open map of every footpath in England', 1);
    const near = story('1', { title: 'Every footpath in England, on an open map' });
    const one = nudgeOf(near, [], [liked]);
    expect(one).toBeGreaterThan(0.1);
    expect(nudgeOf(near, [], [liked, { ...liked, key: 'again' }])).toBe(one);
    expect(nudgeOf(near, [], [{ ...liked, way: -1 }])).toBe(-one);
    expect(nudgeOf(story('2', { title: 'Quantum chips get smaller' }), [], [liked])).toBe(0);
  });
  it('gives a merely similar story a place and no label', () => {
    const s = story('1', { title: 'Every footpath in England, on an open map' });
    const w = weighRelevance([s], {}, {}, withVote(NO_TASTE, vote('A new open map of every footpath in England', 1)));
    expect(w.relevance[s.key]).toBeGreaterThan(0);
    expect(w.correlations).toEqual({});
  });
  it('takes a mark off when it is pressed again', () => {
    const v = vote('x', 1);
    expect(withVote(withVote(NO_TASTE, v), v).votes).toEqual([]);
    expect(withVote(withVote(NO_TASTE, v), { ...v, way: -1 }).votes).toMatchObject([{ way: -1 }]);
  });
});

describe('topics to press', () => {
  it('are the names in a headline, kept whole', () => {
    expect(topicsIn('Show HN: Home Assistant dashboards in Rust', [])).toEqual(['Home Assistant', 'Rust']);
    expect(topicsIn('Schools must publish attendance data', ['Pupil Register'])).toEqual(['Pupil Register']);
  });
  it('are not already on a list', () => {
    const t = withVote(follows('Rust'), vote('Building it in Rust on Postgres', 1));
    expect(suggestTopics(t)).toEqual(['Postgres']);
  });
});
