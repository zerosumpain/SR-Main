import { describe, expect, it } from 'vitest';
import { dailySeries, linkStatus, NO_REFERRER, shareUrl, sourceLabel, tally, urlShape, WITHIN_SITE } from './ledger';

const O = 'https://strangeramblings.com';

describe('share ledger', () => {
  it('builds each kind of address', () => {
    expect(shareUrl('project', O, 'tok', '/projects/policy-engine')).toBe(`${O}/projects/policy-engine?t=tok`);
    expect(shareUrl('project', O, 'tok', 'https://data-spine.com/')).toBe('https://data-spine.com/?t=tok');
    expect(shareUrl('file', O, 'tok')).toBe(`${O}/api/file-shares/tok/download`);
    expect(shareUrl('activity', O, 'tok')).toBe(`${O}/health/shared/tok`);
    expect(shareUrl('research', O, 'tok')).toBe(`${O}/deepdive/share/tok`);
    expect(shareUrl('route', O, 'tok')).toBe(`${O}/follow/tok`);
    expect(shareUrl('conversation', O, 'tok')).toBe(`${O}/jkai/shared/tok`);
    expect(shareUrl('deck', O, 'tok')).toBeNull();
    expect(urlShape('activity', O)).toBe(`${O}/health/shared/…`);
  });

  it('says where a visitor came from', () => {
    expect(sourceLabel(null)).toBe(NO_REFERRER);
    expect(sourceLabel('mail.google.com')).toBe('Gmail');
    expect(sourceLabel('www.linkedin.com')).toBe('LinkedIn');
    expect(sourceLabel('t.co')).toBe('X');
    expect(sourceLabel('www.google.co.uk')).toBe('Google');
    expect(sourceLabel('strangeramblings.com')).toBe(WITHIN_SITE);
    expect(sourceLabel('data-spine.com')).toBe(WITHIN_SITE);
    expect(sourceLabel('www.example.org')).toBe('example.org');
  });

  it('fills a daily series ending today', () => {
    const now = new Date('2026-12-11T15:00:00Z');
    const s = dailySeries(new Map([['2026-12-11', 3], ['2026-12-09', 1]]), now, 3);
    expect(s).toEqual([
      { day: '2026-12-09', opens: 1 },
      { day: '2026-12-10', opens: 0 },
      { day: '2026-12-11', opens: 3 },
    ]);
  });

  it('names a link state', () => {
    const now = new Date('2026-12-11T00:00:00Z');
    expect(linkStatus({ revokedAt: null, expiresAt: null }, now)).toBe('live');
    expect(linkStatus({ revokedAt: null, expiresAt: new Date('2026-12-10') }, now)).toBe('expired');
    expect(linkStatus({ revokedAt: new Date('2026-12-01'), expiresAt: null }, now)).toBe('revoked');
    expect(linkStatus({ revokedAt: null, expiresAt: null, endedAt: new Date() }, now)).toBe('ended');
    expect(linkStatus({ revokedAt: null, expiresAt: null, retired: true }, now)).toBe('retired');
  });

  it('tallies most first', () => {
    expect(tally(['a', 'b', 'b'])).toEqual([{ label: 'b', count: 2 }, { label: 'a', count: 1 }]);
  });
});
