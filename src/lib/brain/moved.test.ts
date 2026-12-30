import { describe, expect, it } from 'vitest';
import { hubTabs } from '$lib/daydream/hub';
import { movedTabs, movedTo } from './moved';

const to = (path: string) => movedTo(new URL(path, 'https://example.test'));

describe('movedTo', () => {
  it('sends the front page and its own links to their new homes', () => {
    expect(to('/jkai/daydreams')).toBe('/jkai');
    expect(to('/jkai/daydreams/')).toBe('/jkai');
    expect(to('/jkai/daydreams?note=piano%201')).toBe('/jkai/thoughts/piano%201');
    expect(to('/jkai/daydreams?roundup=1')).toBe('/jkai/roundup');
    expect(to('/jkai/daydreams?commission=c1')).toBeNull();
  });

  it('reads an old link first, then moves it the same way', () => {
    expect(to('/jkai/daydreams?tab=feed')).toBe('/jkai');
    expect(to('/jkai/daydreams?rate=t1')).toBe('/jkai');
    expect(to('/jkai/daydreams?open=t1&note=n1')).toBe('/jkai/thoughts/n1');
    expect(to('/jkai/daydreams?tab=working')).toBe('/jkai/factory');
    expect(to('/jkai/daydreams?tab=mail')).toBe('/jkai/daydreams/mail');
    expect(to('/jkai/daydreams?tab=solutions')).toBe('/jkai/daydreams/impact');
    expect(to('/jkai/daydreams?tab=feed&commission=c1')).toBe('/jkai/daydreams?commission=c1');
  });

  it('sends the engine rooms to the factory and leaves the rest', () => {
    expect(to('/jkai/daydreams/working')).toBe('/jkai/factory');
    expect(to('/jkai/daydreams/schedule')).toBe('/jkai/factory');
    for (const room of ['mail', 'watches', 'briefing', 'briefing/2033-03-04', 'impact', 'feed']) expect(to(`/jkai/daydreams/${room}`)).toBeNull();
  });
});

describe('movedTabs', () => {
  it('leads back to jkai and keeps only the rooms that stay', () => {
    const tabs = movedTabs(hubTabs({ activeWatches: 1, notesToRate: 2 }));
    expect(tabs.map((t) => t.id)).toEqual(['jkai', 'mail', 'watches', 'briefing', 'impact']);
    expect(tabs[0].href).toBe('/jkai');
  });
});
