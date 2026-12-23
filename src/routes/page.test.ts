import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({ page: { url: new URL('http://x/'), route: { id: '/' }, data: {} }, updated: { current: false } }));
const { NO_DAY } = await import('$lib/landing/ramblers/day');
const { default: Page } = await import('./+page.svelte');
const { ORDER: ENGINE_ROOM } = await import('./projects/engine-room/lib/nav');

const days = (count: number) => Array.from({ length: 28 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, count }));
const AT = '2026-12-21T22:40:00Z';
const vitals = (over: object = {}) => ({ pulse: 64, pulseAt: '2026-12-21T22:31:00Z', town: 'Sampleton', weather: { condition: 'rain', temp: 8, windSpeed: 14, windDirection: 307 }, sun: { alt: -20, rising: false }, sources: { heartRate: true, weather: true }, ...over });

/** Every count set to `n`; null for a page where nothing at all is answering. */
function page(n: number | null) {
  const quiet = n === null;
  const v = n ?? 0;
  const data = {
    figures: {
      at: AT,
      site: { here: n, day: quiet ? null : { views: v, visitors: v }, month: quiet ? null : { views: v, visitors: v }, daily: quiet ? [] : days(v), top: v ? [{ label: 'The Spine', href: '/projects/spine', views: v }] : [] },
      machines: quiet ? null : { callsYesterday: v, callsWeek: v, tokensWeek: v, models: v ? [{ name: 'glm 5.2', share: 1 }] : [], runsWeek: v, workflows: v, clean: v ? 0.97 : null, jkaiSteps: v, jkaiClean: v ? 0.98 : null },
      news: quiet ? null : { day: v, total: v, feeds: v, readMonth: v, talked: v ? [{ title: 'A <b>headline</b>', url: 'https://example.test/1', source: 'Sample News', comments: v }] : [] },
      built: quiet ? null : { sessions: v, toolCalls: v },
    },
    tagline: 'A line of <i>mine</i>.',
    isOwner: false,
    day: NO_DAY,
    posts: [{ slug: 'newest', title: 'The newest & best', publishedAt: '2026-12-20T09:00:00Z' }, { slug: 'before', title: 'The one before', publishedAt: null }],
    vitals: null,
    vitalsNow: quiet ? null : vitals(),
    steps: n,
    health: quiet ? null : { km: v, steps: v },
    daydream: quiet ? null : { questions: v, worth: v ? 0.24 : null, rated: v, cadence: 45, window: 28 },
    valley: quiet ? null : { day: v, generation: v, invented: v, places: v },
    testLines: quiet ? null : v,
    releases: quiet ? null : { total: v, lines: v, days: days(v) },
  };
  const body = (over: object = {}) => render(Page, { props: { data: { ...data, ...over } } as never }).body.replace(/<!--.*?-->/g, '');
  return { data, body };
}
const ids = (html: string) => [...html.matchAll(/class="at[^"]*" id="(\w+)"/g)].map((m) => m[1]);
const ORDER = ['top', 'crowd', 'days', 'read', 'news', 'talk', 'calls', 'models', 'cloth', 'ask', 'agents', 'lines', 'released', 'window', 'walk', 'me', 'valley', 'how'];
/** What a reader gets, tags and hidden drawings aside. */
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the front page, as the server sends it', () => {
  it.each([0, 1, 2, 250, 1_250_000])('hangs every poster, in order, when every count is %i', (n) => {
    const html = page(n).body();
    expect(ids(html)).toEqual(ORDER);
    expect(words(html)).not.toMatch(/NaN|undefined|Infinity|\bnull\b/);
    expect(html).not.toMatch(/answering just now/);
  });

  it('has every figure in the HTML, with no JavaScript', () => {
    const text = words(page(1234).body());
    expect(text.match(/1,234/g)!.length).toBeGreaterThan(25);
    for (const s of ['people reading, you included', '97%', '98%', '24%', 'glm 5.2', 'Sampleton', '64', 'at 22:31', 'The Spine', 'As a table']) expect(text).toContain(s);
  });

  it('says one of a thing properly', () => {
    const text = words(page(1).body());
    expect(text).toContain('person came by, and read 1 page between them');
    expect(text).toContain('just you, by the look of it');
    expect(text).not.toMatch(/\b1 (pages|calls|stories|sources|comments|views|jobs|releases|steps|lines|tokens|notes|times|sessions)\b/);
  });

  it('is a dash and a reason, never a nought, when nothing is answering', () => {
    const html = page(null).body();
    // The valley is not there at all: an outage of its box is not ours to publish.
    expect(ids(html)).toEqual(ORDER.filter((id) => id !== 'valley'));
    expect(html).not.toMatch(/valley<\/h2>/);
    expect(html.match(/class="hatch/g)!.length).toBeGreaterThan(10);
    expect(words(html)).toMatch(/It isn't answering just now/);
    expect(words(html)).not.toMatch(/NaN|undefined|\b0 (visitors|stories|steps)/);
  });

  it('prints my pulse only while it is fresh, and never how long it has been', () => {
    const { body } = page(250);
    for (const v of [null, undefined, vitals({ pulseAt: undefined }), vitals({ pulseAt: '2026-12-21T09:00:00Z' })]) {
      const html = body({ vitalsNow: v });
      const me = words(html.slice(html.indexOf('id="me"'), html.indexOf('id="valley"')));
      expect(me).toContain('No recent heart rate');
      expect(me).not.toMatch(/\b64\b|09:00|quiet|hours|since|ago/i);
    }
  });

  it('says when a reading was from last night, so it does not pass for today', () => {
    const { body, data } = page(250);
    expect(words(body())).toMatch(/at 22:31(?! last night)/);
    const late = body({ figures: { ...data.figures, at: '2026-12-22T01:20:00Z' } });
    expect(words(late)).toContain('at 22:31 last night');
  });

  it('claims nothing the figures do not say', () => {
    const text = words(page(250).body());
    expect(text).not.toMatch(/first time a|worked first time|without a single error|orange strip/);
    expect(text).toContain('notes I rated in the last 28 days');
    expect(text).toMatch(/97% of them had no errors/);
  });

  it('keeps the ways on the page had', () => {
    const html = page(250).body();
    for (const href of ['/releases', '/health', '/projects/engine-room', '/projects/engine-room/daydream', '/projects/engine-room/build/develop#chat', '/projects/spine']) expect(html).toContain(`href="${href}"`);
    expect(html).toMatch(/href="https:\/\/example.test\/1" rel="noopener external nofollow"/);
    expect(html).toContain('A &lt;b>headline&lt;/b>');
    for (const [, to] of html.matchAll(/href="#(\w+)"/g)) expect(ORDER).toContain(to);
  });

  it('links only to engine room pages that exist, never to its endpoints', () => {
    const pages = ENGINE_ROOM.map((s) => s.href);
    const links = [...page(250).body().matchAll(/href="(\/projects\/engine-room[^"#]*)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(5);
    for (const to of links) expect(pages).toContain(to);
  });

  it('sends a plain page: each poster in its own track, and nothing clipped, moved or cut', () => {
    // The torn paper on the releases poster is a drawing made with a clip, and stays.
    const html = page(250).body().replace(/<div class="edge[ "][^>]*>/, '');
    expect(html.match(/<div class="track"/g)).toHaveLength(ORDER.length);
    expect(html).not.toMatch(/data-cuts|data-shut|data-covered|clip-path:/);
  });

  it('hides every drawing from a screen reader', () => {
    const html = page(250).body();
    // One of them is the sheet the cuts are drawn on. The rambler's says so itself.
    expect(html.match(/<canvas(?![^>]*aria-hidden="true")/g)!.length).toBe(html.match(/<div class="(drawing|sheet)[ "][^>]*aria-hidden="true"/g)!.length);
    expect(html.match(/<div class="sheet[ "]/g)).toHaveLength(1);
  });

  it('is my front page: one title, and my line under it as text, never as markup', () => {
    const html = page(250).body();
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(words(html)).toMatch(/JK’s strange ramblings/);
    expect(html).toContain('A line of &lt;i>mine&lt;/i>.');
    expect(html).not.toContain('<i>mine');
  });

  it('ends on the four doors, the two newest posts and the footer', () => {
    const html = page(250).body();
    const way = html.slice(html.indexOf('id="how"')).split('id="way-label"')[1];
    for (const href of ['/projects', '/blog', '/health', '/projects/engine-room', '/blog/newest', '/blog/before', 'https://github.com/jkrup', 'mailto:john@strangeramblings.com', '/rss.xml', 'https://library.strangeramblings.com', '/privacy', '/tos', '/rambler']) expect(way).toContain(`href="${href}"`);
    expect(words(way)).toContain('The newest &amp; best 20 Dec 2026');
    expect(words(way)).toContain('Tuck in the rambler');
    expect(words(page(250).body({ posts: [] }))).toContain("Everything I've written down");
  });

  it('shows a visitor nothing of mine, and me my desk before the cover', () => {
    const Desk = ((r: { push: (s: string) => void }) => r.push('<p>MY DESK</p>')) as never;
    const visitor = page(250).body();
    expect(visitor).not.toContain('MY DESK');
    expect(visitor).not.toContain('href="/admin"');
    const mine = page(250).body({ isOwner: true, desk: { first: null, late: null, folded: false }, Desk, Banner: null });
    expect(mine.indexOf('MY DESK')).toBeGreaterThan(-1);
    expect(mine.indexOf('MY DESK')).toBeLessThan(mine.indexOf('id="top"'));
    expect(mine).toContain('href="/admin"');
  });
});
