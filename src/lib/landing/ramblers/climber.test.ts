import { describe, expect, it } from 'vitest';
import { Climber, placeBubble } from './climber';
import type { ExhibitFacts, Topic } from './exhibits';

const facts = (): ExhibitFacts => ({ visitors: 16, views: 32, month: 2000 });
const FRAME = 1 / 60;
/** Runs him for `s` seconds with the visitor still since the start, unless told. */
function run(c: Climber, s: number, at: number | ((t: number) => number), o: { still?: (t: number) => number; topic?: Topic | null } = {}) {
  const heard: string[] = [];
  for (let t = 0; t < s; t += FRAME) {
    const was = c.bubble;
    c.update(FRAME, { at: typeof at === 'number' ? at : at(t), still: o.still?.(t) ?? t, topic: o.topic === undefined ? 'crowd' : o.topic });
    if (c.bubble && c.bubble !== was) heard.push(c.bubble.text);
  }
  return heard;
}

describe('the rambler on the rail', () => {
  it('keeps pace with a cut exactly, up or down, hand over hand', () => {
    const c = new Climber(1, facts);
    for (let t = 0; t < 1; t += FRAME) {
      c.update(FRAME, { at: 1 + t, still: 0, topic: 'crowd' });
      expect(c.at).toBeCloseTo(1 + t, 5);
      if (t > 0.05 && t < 0.95) expect(c.mode).toBe('wall');
    }
    const grip = c.t;
    c.update(FRAME, { at: 1.5, still: 0, topic: 'crowd' });
    expect(c.t).toBeGreaterThan(grip);
  });

  it('slides after a visitor who jumps, and gets there in about a second', () => {
    const c = new Climber(0, facts);
    run(c, 0.1, 14);
    expect(c.mode).toBe('rope');
    run(c, 1.6, 14);
    expect(c.at).toBe(14);
    expect(c.climbing).toBe(false);
  });

  it('waits for the visitor to settle before he speaks, and says nothing while they move', () => {
    const c = new Climber(1, facts);
    expect(run(c, 6, 1, { still: () => 0.1 })).toEqual([]);
    expect(run(c, 1, 1)).toEqual([]);
    expect(run(c, 1.5, 1, { still: (t) => 1 + t })).toHaveLength(1);
    c.hush();
    expect(c.bubble).toBeNull();
  });

  it('makes three different remarks at most, well apart, and then lets them read', () => {
    const heard = run(new Climber(1, facts), 120, 1);
    expect(heard).toHaveLength(3);
    expect(new Set(heard).size).toBe(3);
  });

  it('does not repeat himself when he comes back', () => {
    const said = new Map();
    const heard = [0, 1, 2, 3].flatMap(() => run(new Climber(1, facts, said), 4, 1));
    expect(new Set(heard).size).toBe(4);
  });

  it('hangs on if they stop half way, and mentions it once', () => {
    const c = new Climber(1, facts);
    const heard = run(c, 30, 1.4);
    expect(c.mode).toBe('wall');
    expect(heard).toHaveLength(1);
    expect(heard[0]).not.toMatch(/\d/);
  });

  it('stands stock still while the page is held: on the right ledge, silent and never moving', () => {
    const c = new Climber(1, facts);
    c.freeze(true);
    const heard = run(c, 1, 1);
    const pose = JSON.stringify(c.pose);
    heard.push(...run(c, 20, 1));
    expect(heard).toEqual([]);
    expect(JSON.stringify(c.pose)).toBe(pose);
    c.update(FRAME, { at: 5, still: 9, topic: 'news' });
    expect(c.at).toBe(5);
    expect(c.climbing).toBe(false);
  });

  it('answers when he is held and let go', () => {
    const c = new Climber(1, facts);
    c.freeze(true);
    c.react('hold');
    expect(c.bubble?.text).toBeTruthy();
    c.freeze(false);
    c.react('unhold');
    expect(run(c, 1, 1, { still: () => 0 })).toHaveLength(1);
  });
});

describe('where his words go', () => {
  const sizes = [{ w: 200, h: 40 }, { w: 110, h: 80 }];
  const view = { top: 48, bottom: 768 };
  it('is level with his head when there is nothing there', () => {
    expect(placeBubble(sizes, 1300, 300, view, [])).toEqual({ x: 1100, y: 280, w: 200, h: 40, size: 0 });
  });
  it('moves off the poster’s words, or takes the narrow shape to fit beside them', () => {
    const line = { x: 900, y: 260, w: 400, h: 60 };
    const at = placeBubble(sizes, 1300, 300, view, [line])!;
    expect(at.y + at.h <= 260 || at.y >= 320).toBe(true);
    const block = { x: 700, y: 0, w: 480, h: 800 };
    expect(placeBubble(sizes, 1300, 300, view, [block])!.size).toBe(1);
  });
  it('is nowhere at all when there are words everywhere, and never off the window', () => {
    expect(placeBubble(sizes, 1300, 300, view, [{ x: 0, y: 0, w: 1400, h: 800 }])).toBeNull();
    expect(placeBubble(sizes, 1300, 40, view, [])!.y).toBeGreaterThanOrEqual(54);
  });
});
