import { describe, expect, it } from 'vitest';
import { PHONE_REACH, STEP, begin, boxOf, bounds, crosses, fit, grow, reveal, zoomAt, type Graph, type Tie } from './graph';

const ties = (prefix: string, n: number): Tie[] => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, label: `${prefix} name number ${i}`, group: 'person', how: null }));
const spot = (g: Graph, id: string) => { const n = g.nodes.find((x) => x.id === id)!; return [n.x, n.y]; };
const clash = (g: Graph) => {
  const boxes = g.nodes.map(boxOf);
  return boxes.some((a, i) => boxes.slice(i + 1).some((b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2));
};

describe('the graph grows', () => {
  it('adds a few at a press, more at the next, and moves nothing already there', () => {
    const start = begin({ id: 'me', label: 'Sam Rivers', group: 'person' });
    const one = grow(start, 'me', ties('a', 12));
    expect(one.added).toHaveLength(STEP);
    expect(one.graph.nodes.find((n) => n.id === 'me')).toMatchObject({ x: 0, y: 0, opened: true, more: 4 });
    const two = grow(one.graph, 'a0', ties('b', 3));
    const three = grow(two.graph, 'me', ties('a', 12));
    expect(three.added).toEqual(['a8', 'a9', 'a10', 'a11']);
    for (const n of one.graph.nodes) expect(spot(three.graph, n.id)).toEqual([n.x, n.y]);
    expect(grow(three.graph, 'me', ties('a', 12)).added).toEqual([]);
  });

  it('never writes one name over another, however far it is taken', () => {
    let g = begin({ id: 'me', label: 'Sam Rivers', group: 'person' });
    g = grow(g, 'me', ties('a', 24)).graph;
    for (const id of ['a0', 'a1', 'a2', 'a3', 'b0', 'c1']) g = grow(g, g.nodes.some((n) => n.id === id) ? id : 'me', ties(String.fromCharCode(98 + g.nodes.length % 5) + g.nodes.length, 8)).graph;
    expect(g.nodes.length).toBeGreaterThan(50);
    expect(clash(g)).toBe(false);
  });

  it('draws a line to one already there instead of adding it twice, once', () => {
    let g = grow(begin({ id: 'me', label: 'Me', group: 'person' }), 'me', ties('a', 2)).graph;
    const r = grow(g, 'a0', [{ id: 'a1', label: 'x', group: 'person', how: 'works with' }, { id: 'me', label: 'Me', group: 'person', how: null }]);
    expect(r.added).toEqual([]);
    expect(r.graph.edges).toHaveLength(3);
    g = grow(r.graph, 'a1', [{ id: 'a0', label: 'x', group: 'person', how: null }]).graph;
    expect(g.edges).toHaveLength(3);
    expect(grow(g, 'nobody', ties('z', 2)).graph).toBe(g);
  });
});

describe('looking at it', () => {
  it('leaves the view alone when the new ones are in sight, and otherwise shows them', () => {
    const v = { x: 400, y: 300, k: 1 };
    expect(reveal(v, { x1: -100, y1: -100, x2: 100, y2: 100 }, 800, 600)).toEqual(v);
    const far = { x1: 300, y1: -50, x2: 600, y2: 50 };
    const to = reveal(v, far, 800, 600);
    expect(to.k).toBe(1);
    expect(far.x2 * to.k + to.x).toBeLessThanOrEqual(800);
    expect(reveal(v, { x1: -3000, y1: -10, x2: 3000, y2: 10 }, 800, 600).k).toBeCloseTo(0.62);
  });

  it('fits everything, and zooms about the pointer', () => {
    const g = grow(begin({ id: 'me', label: 'Me', group: 'person' }), 'me', ties('a', 8)).graph;
    const b = bounds(g.nodes);
    const v = fit(b, 800, 500);
    expect(b.x1 * v.k + v.x).toBeGreaterThanOrEqual(0);
    expect(b.y2 * v.k + v.y).toBeLessThanOrEqual(500);
    const z = zoomAt({ x: 10, y: 20, k: 1 }, 1.5, 100, 100);
    expect((100 - z.x) / z.k).toBeCloseTo(90);
  });

  it('knows a line that runs through a name', () => {
    const box = { x1: -10, y1: -10, x2: 10, y2: 10 };
    expect(crosses({ x: -50, y: 0 }, { x: 50, y: 0 }, box)).toBe(true);
    expect(crosses({ x: -50, y: 30 }, { x: 50, y: 30 }, box)).toBe(false);
    expect(crosses({ x: -50, y: 0 }, { x: -20, y: 0 }, box)).toBe(false);
  });
});

it('keeps every name within reach of the middle on a phone', () => {
  const ties = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, label: `A name of some length ${i}`, group: 'person', how: null }));
  const first = grow(begin({ id: 'm', label: 'Middle', group: 'thing' }), 'm', ties, 8, PHONE_REACH).graph;
  const { graph } = grow(first, 'n2', ties.map((t) => ({ ...t, id: `x${t.id}` })), 8, PHONE_REACH);
  const all = bounds(graph.nodes);
  expect(graph.nodes).toHaveLength(17);
  expect([all.x1 >= -PHONE_REACH, all.x2 <= PHONE_REACH]).toEqual([true, true]);
});
