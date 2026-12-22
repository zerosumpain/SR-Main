import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));
const { coarse, publicTown } = await import('./location');

describe('the place the public is told', () => {
  it('is a town, or something wider', () => {
    expect(publicTown({ suburb: 'Didsbury', city: 'Manchester' })).toBe('Manchester');
    expect(publicTown({ village: 'Little Snoring', municipality: 'North Norfolk', county: 'Norfolk' })).toBe('North Norfolk');
  });
  it('is never a village, hamlet or suburb, even when nothing else is known', () => {
    expect(publicTown({ hamlet: 'Nether Wallop', village: 'Over Wallop', suburb: 'Top End' })).toBeNull();
  });
  it('is worked out from a position rounded to about a kilometre', () => {
    expect([coarse(51.507412), coarse(-0.127653)]).toEqual([51.51, -0.13]);
  });
});
