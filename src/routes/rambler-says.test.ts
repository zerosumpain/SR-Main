import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { everyLine, TOPICS } from '$lib/landing/ramblers/exhibits';
import { factsFrom } from '$lib/landing/ramblers/facts';

vi.mock('$app/state', () => ({ page: { url: new URL('http://x/'), route: { id: '/' }, data: {} }, updated: { current: false } }));
const { NO_DAY } = await import('$lib/landing/ramblers/day');
const { default: Page } = await import('./+page.svelte');

// A different figure everywhere, so that one on the wrong poster is found out.
const days = Array.from({ length: 28 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, count: 40 + i * 7 }));
const data = {
  figures: {
    at: '2026-12-21T22:40:00Z',
    site: { here: 5, day: { views: 1312, visitors: 419 }, month: { views: 9000, visitors: 3000 }, daily: days, top: [{ label: 'The Spine', href: '/projects/spine', views: 733 }, { label: 'Writing', href: '/blog', views: 86 }] },
    machines: { callsYesterday: 2265, callsWeek: 14_991, tokensWeek: 98_765_432, models: [{ name: 'glm 5.2', share: 0.61 }, { name: 'others', share: 0.39 }], runsWeek: 1343, workflows: 17, clean: 0.974, jkaiSteps: 178, jkaiClean: 0.983 },
    news: { day: 327, total: 11_192, feeds: 13, readMonth: 49, talked: [{ title: 'One', url: 'https://example.test/1', source: 'Sample News', comments: 585 }, { title: 'Two', url: 'https://example.test/2', source: 'Other News', comments: 1257 }] },
    built: { sessions: 134, toolCalls: 25_945 },
  },
  tagline: '', isOwner: false, day: NO_DAY, vitals: null,
  posts: [{ slug: 'newest', title: 'The newest', publishedAt: '2026-12-20T09:00:00Z' }],
  vitalsNow: { pulse: 64, pulseAt: '2026-12-21T22:31:00Z', town: 'Sampleton', weather: { condition: 'rain', temp: 8.4, windSpeed: 14.2, windDirection: 307 }, sun: { alt: -20, rising: false }, sources: { heartRate: true, weather: true } },
  steps: 3022, health: { km: 1781.4, steps: 2_411_324 },
  daydream: { questions: 173, worth: 0.58, rated: 36, cadence: 45, window: 28 },
  valley: { day: 3963, generation: 28, invented: 235, places: 92 },
  testLines: 178_274, releases: { total: 1180, lines: 2_431_009, days },
};
const html = render(Page, { props: { data } as never }).body.replace(/<!--.*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
const poster = (id: string) => {
  const from = html.indexOf(`id="${id}"`);
  const to = html.indexOf('class="at', from + 1);
  return html.slice(from, to < 0 ? undefined : to).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
};

describe('what the rambler says about a poster', () => {
  const facts = factsFrom({ ...data, vitals: data.vitalsNow, bpm: 64 } as never);
  it('has no figure in it that the poster does not print', () => {
    let figures = 0;
    for (const t of TOPICS) {
      if (t === 'writing' || t === 'footer') continue;
      const words = poster(t).toLowerCase();
      expect(words.length, t).toBeGreaterThan(50);
      for (const line of everyLine(t, facts))
        for (const n of line.replaceAll('glm 5.2', '').match(/\d[\d,.]*\d|\d/g) ?? []) {
          figures++;
          expect(words, `"${line}" at ${t}`).toMatch(new RegExp(`(^|[^\\d,.])${n.replaceAll('.', '\\.')}(?![\\d]|,\\d)`));
        }
    }
    expect(figures).toBeGreaterThan(35);
  });
  it('is not a figure at all while nothing is answering', () => {
    const quiet = factsFrom({ figures: { at: '', site: { here: null, day: null, month: null, daily: [], top: [] }, machines: null, news: null, built: null }, vitals: null, bpm: null, steps: null, health: null, daydream: null, valley: null, testLines: null, releases: null, posts: [] });
    for (const t of TOPICS) for (const line of everyLine(t, quiet)) expect(line).not.toMatch(/\d/);
  });
});
