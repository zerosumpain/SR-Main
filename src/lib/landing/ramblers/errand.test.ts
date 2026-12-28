import { describe, expect, it } from 'vitest';
import { back, route } from './errand.svelte';

const bubble = { x: 1200, floor: 800 };
describe('the run to the bubble', () => {
  it('leaps down, then runs, and is there in under two seconds from anywhere', () => {
    for (const from of [{ x: 100, y: 200, P: 1.5 }, { x: 1190, y: 40, P: 1 }, { x: 1350, y: 790, P: 2 }, null]) {
      const legs = route(from, bubble, 1.5);
      expect(legs.at(-1)!.to).toEqual({ x: 1200, y: 800, P: 1.5 });
      if (from) expect(legs[0].from).toEqual(from);
      legs.slice(1).forEach((l, i) => expect(l.from).toEqual(legs[i].to));
      expect(legs.reduce((n, l) => n + l.secs, 0)).toBeLessThanOrEqual(2);
      expect(back(legs).at(-1)!.to).toEqual(legs[0].from);
    }
  });
});
