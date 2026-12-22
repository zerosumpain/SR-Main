import { describe, expect, it } from 'vitest';
import { blockingAdvisories, introduced } from '../../scripts/check-new-advisories.mjs';

const advisory = (name: string, id: string, severity = 'high') => ({ name, title: `${name} ${id}`, url: `https://github.com/advisories/${id}`, severity });
const report = (...entries: Array<[string, unknown[]]>) => ({ vulnerabilities: Object.fromEntries(entries.map(([name, via]) => [name, { name, via }])) });

describe('check-new-advisories', () => {
  it('ignores an advisory the base already had, and reports the one the change adds', () => {
    const base = blockingAdvisories(report(['glob', [advisory('glob', 'GHSA-old')]]));
    const head = blockingAdvisories(report(['glob', [advisory('glob', 'GHSA-old')]], ['katex', [advisory('katex', 'GHSA-new', 'critical')]]));
    expect(introduced(head, base)).toEqual([expect.stringContaining('GHSA-new')]);
  });

  it('counts a second advisory on a package that already had one', () => {
    const base = blockingAdvisories(report(['glob', [advisory('glob', 'GHSA-old')]]));
    const head = blockingAdvisories(report(['glob', [advisory('glob', 'GHSA-old'), advisory('glob', 'GHSA-new')]]));
    expect(introduced(head, base)).toHaveLength(1);
  });

  it('blocks only high and critical, and does not count a package named by another', () => {
    const head = blockingAdvisories(report(['a', [advisory('a', 'GHSA-1', 'moderate')]], ['b', ['a']]));
    expect(head.size).toBe(0);
  });

  it('counts everything as new when the base could not be read', () => {
    const head = blockingAdvisories(report(['glob', [advisory('glob', 'GHSA-old')]]));
    expect(introduced(head, new Map())).toHaveLength(1);
  });
});
