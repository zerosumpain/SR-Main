import { describe, expect, it } from 'vitest';
import { weighRelevance } from './desk';
import { story } from './fixture';
import { judgePrompt, overTheBar, readVerdicts, relevanceOf, weighEntity, type Lens } from './relevance';

const lenses: Lens[] = [{ id: '1', name: 'Pupil Register', type: 'data_source', summary: 'x', weight: 1 }];

describe('which things a story is read against', () => {
  it('puts a thing in several kinds of source above a well-connected one in a single kind', () => {
    const inWork = weighEntity({ degree: 15, notes: 7, recent: 4, sources: 3, confirmed: false });
    const ownSystem = weighEntity({ degree: 400, notes: 60, recent: 0, sources: 1, confirmed: false });
    expect(inWork).toBeGreaterThan(ownSystem);
  });
  it('reads only the stories worth it', () => {
    const p = { popularity: 0.2, velocity: 0.2, perHour: 1, measured: true, trend: null, line: [] };
    expect(overTheBar({ alsoOn: [] }, p, false, false)).toBe(false);
    expect(overTheBar({ alsoOn: [] }, { ...p, velocity: 0.7 }, false, false)).toBe(true);
    expect(overTheBar({ alsoOn: [] }, undefined, false, true)).toBe(true);
  });
});

describe('what comes back', () => {
  it('keeps a listed name, drops an invented one, and leaves the unread to be asked about again', () => {
    const v = readVerdicts({ stories: [
      { key: 'a', level: 3, names: ['pupil register', 'Made Up'], why: 'It  changes who may ask for it.' },
      { key: 'b', level: 2, names: ['Made Up'], why: 'No.' }, { key: 'not-offered', level: 3, names: ['Pupil Register'] },
    ] }, ['a', 'b', 'c'], lenses, 'now')!;
    expect(v.a).toEqual({ level: 3, names: ['Pupil Register'], why: 'It changes who may ask for it.', at: 'now' });
    expect(Object.keys(v)).toEqual(['a']);
    expect(readVerdicts({}, ['a'], lenses, 'now')).toBeNull();
  });
  it('knows a name copied with its kind, as the list gives it', () => {
    const v = readVerdicts({ stories: [{ key: 'a', level: 2, names: ['Pupil Register (data source)'], why: 'It bears on it.' }] }, ['a'], lenses, 'now')!;
    expect(v.a).toMatchObject({ level: 2, names: ['Pupil Register'] });
  });
  it('does not take an empty answer for "nothing to do with him"', () => {
    expect(readVerdicts({ stories: [] }, ['a'], lenses, 'now')).toBeNull();
    expect(readVerdicts({ stories: [{ key: 'a', level: 0 }] }, ['a', 'b'], lenses, 'now')).toEqual({ a: { level: 0, names: [], why: '', at: 'now' } });
  });
  it('cannot be reached from a story key such as __proto__', () => {
    expect(readVerdicts({ stories: [{ key: '__proto__', level: 3, names: ['Pupil Register'] }] }, ['a'], lenses, 'now')).toBeNull();
  });
  it('fences the stories', () => {
    const prompt = judgePrompt({ stories: [story('1')], lenses, mark: 'M', fence: (t, m) => `<${m}>${t}</${m}>` });
    expect(prompt).toContain('<M>key: hacker-news:1');
  });
});

describe('the two readings together', () => {
  const named = { score: 0.8, names: ['Spine'], why: 'You keep notes on it.', evidence: null };
  it('lets a reading of the story overrule a word they share', () => {
    expect(relevanceOf({ level: 0, names: [], why: '', at: '' }, named)?.score).toBe(0.32);
    expect(relevanceOf({ level: 1, names: ['Spine'], why: '', at: '' }, named)?.score).toBe(0.45);
    expect(relevanceOf(undefined, named)).toMatchObject({ score: 0.8, judged: false });
    expect(relevanceOf(undefined, undefined)).toBeNull();
  });
  it('takes the label off a coincidence and puts one on a story that names nothing', () => {
    const [a, b] = [story('1'), story('2')];
    const w = weighRelevance([a, b], { [a.key]: named }, { [a.key]: { level: 0, names: [], why: '', at: '' }, [b.key]: { level: 2, names: ['Pupil Register'], why: 'It bears on it.', at: '' } });
    expect(Object.keys(w.correlations)).toEqual([b.key]);
    expect(w.relevance[b.key]).toBe(0.7);
  });
});
