/** The phone's shapes, and the examples the app copies. The routes are held to the same examples in `research-routes.integration.test.ts`. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nativeFactCheck } from '$lib/jkai/native-rich';
import { checkWire, contentWire, pageOf, runRow, safePage, thingWire, waysFor } from './phone-wire';

const DIR = 'src/lib/research/native-fixtures';
const fixture = (name: string) => JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8'));
const keys = (o: object) => Object.keys(o).sort();

const card = {
  id: 'r1', topic: 'How often do trains run?', kind: 'knowledge' as const, mode: 'once', engine: 'steps', depth: 'investigation',
  status: 'working' as const, live: true, sentence: 'Working: 1 source', summary: '', createdAt: '2026-05-14T09:30:00.000Z',
  completedAt: null, durationMs: null, newCount: 0, sources: 1, findings: 0, href: '/research/r1',
};
const made = {
  id: 't1', sessionId: 'r1', sessionIds: ['r1'], kind: 'microsite', title: 'Page', status: 'ready', href: null, error: null,
  costUsd: 1.5, shared: false, stale: null, unsupported: [], createdAt: '2026-05-14T09:30:00.000Z', updatedAt: '2026-05-14T09:30:00.000Z',
  preview: null,
};

describe('the examples the app copies', () => {
  it('are all readable, and hold nothing private', () => {
    const files = readdirSync(DIR);
    expect(files.length).toBeGreaterThan(30);
    for (const f of files) {
      const text = readFileSync(`${DIR}/${f}`, 'utf8');
      expect(() => JSON.parse(text), f).not.toThrow();
      expect(text, f).not.toMatch(/100\.\d+\.\d+\.\d+|strangeramblings|@gmail/);
    }
  });

  it('match what the projections make', () => {
    expect(keys(runRow(card, { owner: true }))).toEqual(keys(fixture('library').runs[0]));
    expect(keys(thingWire(made, { owner: true, canWrite: true }))).toEqual(keys(fixture('things').items[0]));
    const at = new Date('2026-05-14T09:30:00.000Z');
    const check = checkWire({ id: 'c1', principalId: 'owner', sessionId: null, claim: 'A claim.', claimKey: 'a claim', status: 'done', verdict: 'not-found', summary: null, evidence: [], askedFrom: 'phone', error: null, createdAt: at, checkedAt: at });
    expect(keys(check)).toEqual(keys(fixture('check').check));
    expect(check.verdictLabel).toBe('Not settled');
    expect(JSON.stringify(check)).not.toContain('owner');
    const message = { factCheck: { v: 1, state: 'done', found: [{ said: 'Trains from Exampleton run every five minutes.', verdict: 'disputed', quote: 'Trains run every ten minutes on weekdays.', title: 'The timetable', url: 'https://example.test/timetable', date: '2026-05-01' }] } };
    expect({ factCheck: nativeFactCheck(message) }).toEqual(fixture('message-fact-check'));
  });
});

describe('what a member is not sent', () => {
  it('has no cost, no long ways and nothing of the owner’s to do', () => {
    expect(thingWire(made, { owner: false, canWrite: true })).toMatchObject({ costUsd: null, can: { remake: false, delete: true, share: false, drive: false } });
    expect(waysFor({ owner: false }, () => '').map((w) => w.id)).toEqual(['instant', 'scan', 'brief']);
    expect(runRow(card, { owner: false }).canAdd).toBe(false);
  });
});

describe('a made page on a phone', () => {
  it('forbids scripts before anything of its own', () => {
    const page = safePage('<!doctype html><html><head><script>x()</script></head><body></body></html>', 'html');
    expect(page.indexOf("default-src 'none'")).toBeLessThan(page.indexOf('<script>'));
    expect(safePage('<p>no head</p>', 'html')).toMatch(/^<meta http-equiv="Content-Security-Policy"/);
    expect(safePage('<svg/>', 'svg')).toContain("default-src 'none'");
  });

  it('sends nothing half made, and points at the site for what lives there', () => {
    expect(contentWire({ status: 'working', content: null, href: '/projects/casebook/packs/x/editor' })).toEqual({ type: 'link', path: '/projects/casebook/packs/x/editor' });
    expect(contentWire({ status: 'queued', content: null, href: null })).toBeNull();
    expect(contentWire({ status: 'failed', content: { type: 'markdown', markdown: 'old' }, href: null })).toBeNull();
    expect(contentWire({ status: 'ready', content: { type: 'something-new' }, href: null })).toBeNull();
  });
});

it('pages a list', () => {
  expect(pageOf([1, 2, 3], 0, 2)).toEqual({ items: [1, 2], total: 3, next: 2 });
  expect(pageOf([1, 2, 3], 2, 2)).toEqual({ items: [3], total: 3, next: null });
});
