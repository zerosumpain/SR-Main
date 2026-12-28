import { describe, expect, it } from 'vitest';
import type { Stroke } from '$lib/games/draw-guess';
import { fold, hintWords, type Held } from './ink';

const s = (id: number, ...points: [number, number][]): Stroke => ({ id, color: 'red', width: 6, points });
const op = (seq: number, id: number, ...points: [number, number][]) => ({ seq, op: 'stroke' as const, id, color: 'red' as const, width: 6 as const, points });

describe('fold', () => {
  it('takes a whole drawing, then its changes in order: more of a line, undo, clear', () => {
    let h: Held = fold(null, { revision: 3, since: null, strokes: [s(1, [0, 0])], ops: null });
    h = fold(h, { revision: 5, since: 3, strokes: null, ops: [op(4, 1, [1, 1]), op(5, 2, [9, 9])] });
    expect(h).toEqual({ revision: 5, strokes: [s(1, [0, 0], [1, 1]), s(2, [9, 9])] });
    h = fold(h, { revision: 6, since: 5, strokes: null, ops: [{ seq: 6, op: 'undo' }] });
    expect(h.strokes).toEqual([s(1, [0, 0], [1, 1])]);
    h = fold(h, { revision: 7, since: 6, strokes: null, ops: [{ seq: 7, op: 'clear' }] });
    expect(h).toEqual({ revision: 7, strokes: [] });
  });

  it('changes nothing when the same frame comes twice, and never edits the wire', () => {
    const whole = { revision: 1, since: null, strokes: [s(1, [0, 0])], ops: null };
    const more = { revision: 2, since: 1, strokes: null, ops: [op(2, 1, [1, 1])] };
    const h = fold(fold(fold(null, whole), more), more);
    expect(h.strokes[0].points).toEqual([[0, 0], [1, 1]]);
    expect(whole.strokes[0].points).toEqual([[0, 0]]);
  });
});

it('reads a hint as words of blanks and given-away letters', () => {
  expect(hintWords('i__ _r')).toEqual([['i', null, null], [null, 'r']]);
});
