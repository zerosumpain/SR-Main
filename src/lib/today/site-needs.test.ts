import { describe, expect, it } from 'vitest';
import { needsYou, someOf, type Reads } from './site-needs';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const quiet: Reads = {
  connections: { items: [], checkedAt: '2026-12-21T11:40:00Z' },
  services: { down: [] },
  workflows: { waiting: [], failed: [] },
  advisories: { critical: 0, high: 0, at: '2026-12-18T06:00:00Z', ok: true },
  requests: { names: [] },
  responses: { held: 0 },
  daydreams: { toRate: 0, checks: 0 },
};
const lines = (r: Partial<Reads>) => needsYou({ ...quiet, ...r }, NOW).rows.map((x) => x.text);
const mark = (label: string, auth = false) => ({ id: label, label, auth, since: '2026-12-20T09:00:00Z', hint: 'Sign in again.', href: '/fix' });

describe('needs you', () => {
  it('is empty when everything was read and nothing waits', () => {
    const got = needsYou(quiet, NOW);
    expect(got.rows).toEqual([]);
    expect(got.checked).toHaveLength(7);
  });

  it('never lets a failed read pass as all clear', () => {
    const none = Object.fromEntries(Object.keys(quiet).map((k) => [k, null])) as unknown as Reads;
    const got = needsYou(none, NOW);
    expect(got.rows).toHaveLength(7);
    expect(got.checked).toEqual([]);
    expect(got.rows.every((r) => r.text.startsWith('Could not read '))).toBe(true);
  });

  it('says when a check has gone quiet or never ran', () => {
    expect(lines({ connections: { items: [], checkedAt: null } })).toEqual(['Connections have never been checked here']);
    expect(lines({ connections: { items: [], checkedAt: '2026-12-19T09:00:00Z' } })[0]).toMatch(/^Connections were last checked on Sat/);
    expect(lines({ advisories: 'none' })).toEqual(['The weekly security check has never run here']);
    expect(lines({ advisories: { critical: 0, high: 0, at: '2026-12-01T06:00:00Z', ok: true } })[0]).toContain('last ran on');
    expect(lines({ advisories: { critical: 0, high: 0, at: '2026-12-20T06:00:00Z', ok: false } })).toEqual(['The last security check did not finish']);
  });

  it('names one thing, counts several, and puts the worst first', () => {
    const wf = (title: string) => ({ title, href: `/jkai/canvas/${title}`, error: 'no answer', finished: false });
    expect(
      lines({
        daydreams: { toRate: 4, checks: 0 },
        workflows: { waiting: [], failed: [wf('Morning briefing')] },
        connections: { items: [mark('Gmail', true)], checkedAt: '2026-12-21T11:40:00Z' },
      }),
    ).toEqual(['Gmail needs signing in again', 'Morning briefing failed today', '4 notes from jkai to rate']);
    expect(lines({ workflows: { waiting: [], failed: [{ ...wf('A'), finished: true }] } })).toEqual(['A finished today with a problem']);
    expect(lines({ workflows: { waiting: [wf('A'), wf('B')], failed: [] } })).toEqual(['2 workflows are waiting for your answer']);
    expect(lines({ advisories: { critical: 1, high: 0, at: '2026-12-18T06:00:00Z', ok: true } })).toEqual(['1 critical security advisory to look at']);
  });

  it('folds a long run of broken connections into one line', () => {
    const got = lines({ connections: { items: ['A', 'B', 'C', 'D', 'E'].map((l) => mark(l)), checkedAt: '2026-12-21T11:40:00Z' } });
    expect(got).toEqual(['A has stopped working', 'B has stopped working', '3 more connections are down']);
  });

  it('writes a list the way it is said', () => {
    expect(someOf(['A'])).toBe('A');
    expect(someOf(['A', 'B', 'C'])).toBe('A, B and C');
    expect(someOf(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
  });
});
