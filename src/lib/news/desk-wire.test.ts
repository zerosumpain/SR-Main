import { describe, expect, it } from 'vitest';
import type { NewsDesk } from './desk';
import { deskWire } from './desk-wire';
import { story } from './fixture';
import type { Pulse } from './pulse';

const pulse: Pulse = { popularity: 1, velocity: 0.5, perHour: 40, measured: true, trend: 'rising', line: [1, 2] };
const [a, b] = [story('1'), story('2')];
const desk = {
  feed: { view: 'top', stories: [a], sources: [], updatedAt: 'now', newSinceLast: 0, cached: false }, sort: 'heat', stats: {}, correlations: {}, anchorCount: 0, readKeys: [], keptKeys: [],
  pulses: { [a.key]: pulse }, relevance: { [a.key]: 0.7 }, votes: { [a.key]: 1 }, leftOut: [{ word: 'golf', stories: 2 }],
  brief: { at: 'now', lede: 'x', headlines: [], threads: [], overall: '', first: [{ key: b.key, why: 'y' }], read: [b.key], stories: [b], pulses: { [b.key]: pulse }, relevance: {}, correlations: { [b.key]: { score: 1, names: ['n'], why: '', evidence: null } } },
} as unknown as NewsDesk;

describe('the desk a client draws', () => {
  const wire = deskWire(desk, { graph: false, research: false, note: false, ask: false, ownerData: false }, new Set([b.key]));
  it('gives each row its figures and the mark on it', () => {
    expect(wire.stories[0]).toMatchObject({ key: a.key, pulse: { perHour: 40 }, relevance: 0.7, vote: 1 });
    expect(wire.leftOut).toEqual([{ word: 'golf', stories: 2 }]);
  });
  it('carries every story the top of the page names, with enough to draw and open it', () => {
    expect(wire.brief.stories).toMatchObject([{ key: b.key, title: b.title, url: b.url, pulse: { perHour: 40 }, relevance: null, read: true, favourite: true, vote: 0 }]);
    expect(Object.keys(wire.brief).sort()).toEqual(['at', 'first', 'headlines', 'lede', 'overall', 'stories', 'threads']);
  });
});
