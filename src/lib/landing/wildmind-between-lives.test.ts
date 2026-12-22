// Between lives, end to end in Wildmind's real shape. The payload in
// fixtures/wildmind-between-lives.json is what Wildmind's publicSnapshot
// (server/public.ts) returned for a valley whose third life has just ended of
// thirst, after the second died of hunger and the first of the cold. Earlier
// tests built the between-lives data by hand, so they never saw the real order
// of earlierLives: the life that has just ended comes first.

import { describe, expect, it } from 'vitest';
import recorded from './fixtures/wildmind-between-lives.json';
import { parseSnapshot, project } from './wildmind';
import { traceGrid } from './wildmind-trace.server';

const NOW = Date.parse('2026-10-10T13:30:00Z');

function between() {
  const snap = parseSnapshot(recorded);
  if (!snap?.terrain) throw new Error('the recorded payload no longer parses');
  return project(snap, NOW, NOW, traceGrid(snap.terrain, snap.terrainVersion));
}

describe('between lives, from a real Wildmind payload', () => {
  it('reads Wildmind’s order: the life that just ended leads earlierLives', () => {
    const w = between();
    expect(w.state).toBe('between-lives');
    expect(w.generation).toBe(3);
    expect(w.earlierLives.map((l) => l.cause)).toEqual(['thirst', 'starvation', 'cold']);
  });
});
