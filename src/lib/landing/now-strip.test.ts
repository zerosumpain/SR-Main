import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import NowStrip from '$lib/components/landing/NowStrip.svelte';
import type { NowFigures } from '$lib/now/now';
import { inTime, stripFigures, stripItems, type StripFigures } from './now-strip';

const FIVE: StripFigures = { here: 3, views: 412, calls: 1204, runs: 212, stories: 48_210 };
const NONE: StripFigures = { here: null, views: null, calls: null, runs: null, stories: null };

describe('the live strip', () => {
  it('takes five numbers from the /now figures and nothing else', () => {
    const f = {
      at: '',
      site: { here: 3, day: { views: 412, visitors: 80 }, month: null, daily: [], top: [] },
      machines: { callsYesterday: 1204, runsWeek: 212 },
      news: { total: 48_210, talked: [{ title: 'A headline' }] },
    } as unknown as NowFigures;
    expect(stripFigures(f)).toEqual(FIVE);
    expect(stripFigures({ ...f, machines: null, news: null, site: { ...f.site, here: null, day: null } })).toEqual(NONE);
  });

  it('prints the five with one way on, and a spoken word for a figure that is not in', () => {
    const html = render(NowStrip, { props: { first: { ...FIVE, here: null } } }).body;
    for (const s of ['412', '1,204', '212', '48.2k', 'page views, 24 hours', 'workflow runs this week', 'not answering']) expect(html).toContain(s);
    expect(html.match(/<a /g)?.length).toBe(1);
    expect(html).toMatch(/href="\/now"[^>]*>All the live figures/);
  });

  it('is not there at all when nothing is in', () => {
    expect(stripItems(NONE)).toEqual([]);
    for (const first of [null, NONE]) expect(render(NowStrip, { props: { first } }).body).not.toMatch(/<(section|ul|a)\b/);
  });

  it('gives up on a slow read, and on a failed one', async () => {
    vi.useFakeTimers();
    const slow = inTime(new Promise<number>(() => {}));
    await vi.advanceTimersByTimeAsync(400);
    expect(await slow).toBeNull();
    vi.useRealTimers();
    expect(await inTime(Promise.reject(new Error('no database')))).toBeNull();
    expect(await inTime(Promise.resolve(7))).toBe(7);
  });
});
